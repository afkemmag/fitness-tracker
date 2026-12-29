import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { tick, webhook } from '../src/integrations/telegram.js';

const migration = readFileSync(new URL('../migrations/0002.sql', import.meta.url), 'utf8');
const chat = { id: 42, type: 'private' };
const from = { id: 42 };
const command = (text, update_id = 1) => ({ update_id, message: { from, chat, text } });
const click = (data, update_id = 1) => ({ update_id, callback_query: {
  id: `cb${update_id}`, from, message: { chat, from: { id: 77, is_bot: true } }, data
} });

function fixture(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(migration);
  const DB = { prepare: sql => ({ bind: (...args) => ({
    run: async () => ({ meta: db.prepare(sql).run(...args) })
  }) }) };
  const env = { DB, TELEGRAM_OWNER_ID: '42', TELEGRAM_BOT_TOKEN: 'dummy', TELEGRAM_WEBHOOK_SECRET: 'test' };
  const snapshot = { today: '2026-12-28', entries: [], settings: { target: 4 } };
  const calls = [], records = [];
  const app = {
    snapshot: async () => snapshot, due: () => 'initial', count: () => 2,
    record: async (...args) => records.push(args),
    fetch: async (url, options) => {
      calls.push({ method: url.split('/').pop(), ...JSON.parse(options.body) });
      return Response.json({ ok: true });
    }
  };
  const post = (body, secret = 'test') => webhook(new Request('https://example.org/', {
    method: 'POST', headers: { 'X-Telegram-Bot-Api-Secret-Token': secret }, body: JSON.stringify(body)
  }), env, app);
  return { app, env, snapshot, calls, records, post };
}

test('reject wrong secret, non-owner, groups, mismatched chats and unrecognized inputs before DB access', async t => {
  const { app, post, calls, records } = fixture(t);
  app.snapshot = () => assert.fail('unexpected DB access');
  assert.equal((await post(command('/done'), 'bad')).status, 403);
  const foreign = click('done:2026-12-28');
  foreign.callback_query.from = { id: 17 };
  await post(foreign);
  for (const change of [{ from: { id: 17 } }, { chat: { ...chat, type: 'group' } }, { chat: { ...chat, id: 17 } }]) {
    const update = command('/done');
    Object.assign(update.message, change);
    await post(update);
  }
  await post(command('/login'));
  await post(click('done'));
  assert.deepEqual([calls, records], [[], []]);
});

test('commands show local date, policy count and dated actions; retries are idempotent', async t => {
  const { post, calls, records, snapshot, env } = fixture(t);
  await post(command('/start'));
  await post(command('/today', 2));
  await Promise.all([post(command('/done', 3)), post(command('/done', 3))]);
  assert.equal(calls.length, 3);
  for (const call of calls.slice(0, 2)) {
    assert.equal(call.chat_id, '42');
    assert.match(call.text, /2026-12-28.*2\/4/s);
    assert.deepEqual(call.reply_markup.inline_keyboard.flat().map(b => b.callback_data),
      ['done', 'skip', 'snooze'].map(a => `${a}:${snapshot.today}`));
  }
  assert.equal(records.length, 1);
  assert.deepEqual(records[0].slice(0, 4), [env.DB, snapshot.today, 'done', 30]);
});

test('dated callbacks acknowledge expired days without writing; valid actions record once', async t => {
  const { post, calls, records, snapshot } = fixture(t);
  await post(click('done:2026-12-27'));
  assert.match(calls[0].text, /expired/i);
  const actions = ['done', 'skip', 'snooze'];
  for (const [i, action] of actions.entries()) {
    const update = click(`${action}:${snapshot.today}`, i + 2);
    await post(update);
    await post(update);
  }
  assert.deepEqual(records.map(args => args.slice(1, 3)), actions.map(a => [snapshot.today, a]));
  assert.equal(calls.length, 4);
  assert.ok(calls.every(c => c.method === 'answerCallbackQuery'));
});

test('atomic daily slot claims bound concurrent sends and reset on the next local day', async t => {
  const { app, env, calls, snapshot } = fixture(t);
  const run = () => tick(env, 123456, app);
  for (const slot of ['none', 'unexpected', 'initial', 'followup', 'initial']) {
    app.due = (state, now) => {
      assert.equal(state, snapshot);
      assert.equal(now, 123456);
      return slot;
    };
    await Promise.all(Array.from({ length: 8 }, run));
  }
  assert.equal(calls.length, 2);
  snapshot.today = '2026-12-29';
  assert.equal(await run(), true);
  assert.equal(calls.length, 3);
});

test('ambiguous delivery failure consumes slot without exposing URL', async t => {
  const { app, env } = fixture(t);
  let attempts = 0;
  app.fetch = async url => { attempts++; throw new Error(url); };
  assert.equal(await tick(env, 1, app), false);
  assert.equal(await tick(env, 2, app), false);
  assert.equal(attempts, 1);
});

test('missing configuration is quiet', async t => {
  const { post, app, env } = fixture(t);
  app.snapshot = () => assert.fail('unexpected DB access');
  delete env.TELEGRAM_WEBHOOK_SECRET;
  assert.equal((await post(command('/done'))).status, 204);
  delete env.TELEGRAM_BOT_TOKEN;
  assert.equal(await tick(env, 0, app), false);
});
