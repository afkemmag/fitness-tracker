import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { configure, localClock, record, snapshot } from '../src/repositories/tracker.js';

const day = '2025-01-06'; // Monday UTC, still Sunday in Los Angeles.
const now = Date.parse(`${day}T00:05Z`);
const defaults = { zone: 'UTC', time: '18:00', target: 4, enabled: false };

function database(t) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  sql.exec(readFileSync(new URL('../migrations/0001.sql', import.meta.url), 'utf8'));
  return {
    prepare(query) {
      const stmt = sql.prepare(query);
      const bind = (...args) => ({
        first: async () => stmt.get(...args) ?? null,
        all: async () => ({ results: stmt.all(...args).map(row => ({ ...row })) }),
        run: async () => stmt.run(...args),
      });
      return { bind, ...bind() };
    },
  };
}

test('midnight and DST use local wall time', () => {
  assert.deepEqual(localClock(now, 'UTC'), { day, time: '00:05' });
  for (const [utc, time] of [['06:59', '01:59'], ['07:00', '03:00']]) {
    assert.deepEqual(localClock(Date.parse(`2025-03-09T${utc}Z`), 'America/New_York'),
      { day: '2025-03-09', time });
  }
});

test('settings determine today, Monday and the only writable day', async t => {
  const db = database(t);
  assert.deepEqual(await snapshot(db, now), { today: day, weekStart: day, settings: defaults, entries: [] });
  const settings = { zone: 'America/Los_Angeles', time: '23:59', target: 7, enabled: true };
  await configure(db, settings);
  const today = '2025-01-05';
  assert.deepEqual(await snapshot(db, now), { today, weekStart: '2024-12-30', settings, entries: [] });
  await record(db, today, 'done', undefined, now);
  await assert.rejects(record(db, day, 'skip', 0, now), /today/);
  await assert.rejects(record(db, today, 'undo', 0, now + 86400000), /today/);
  assert.equal((await snapshot(db, now)).entries[0].minutes, 30);
});

test('invalid settings and records leave the database unchanged', async t => {
  const db = database(t);
  for (const bad of [{ zone: 'Mars/Olympus' }, { zone: '+01:00' }, { zone: undefined },
    { time: '8:00' }, { time: '24:00' }, { time: '23:60' }, { target: 0 }, { target: 8 },
    { target: 1.5 }, { enabled: 'false' }]) {
    await assert.rejects(configure(db, { ...defaults, ...bad }));
  }
  await assert.rejects(record(db, day, 'delete', 30, now), /action/);
  await assert.rejects(record(db, day, 'done', -1, now), /minutes/);
  assert.deepEqual(await snapshot(db, now), { today: day, weekStart: day, settings: defaults, entries: [] });
});

test('retries preserve snooze deadline and completion; undo clears the day', async t => {
  const db = database(t);
  const click = (action, offset = 0, minutes = 0) => record(db, day, action, minutes, now + offset);
  const entries = async () => (await snapshot(db, now)).entries;
  await click('snooze');
  await click('snooze', 1000);
  assert.deepEqual(await entries(), [{ day, status: 'snoozed', minutes: 0, until: now + 1800000 }]);
  await click('snooze', 1800000);
  assert.equal((await entries())[0].until, now + 3600000);
  await click('skip', 1800001);
  await click('skip', 1800002);
  assert.deepEqual(await entries(), [{ day, status: 'skipped', minutes: 0, until: 0 }]);
  await click('done', 1800003, 45);
  await click('done', 1800004, 15);
  await click('skip', 1800005);
  await click('snooze', 1800006);
  assert.deepEqual(await entries(), [{ day, status: 'done', minutes: 45, until: 0 }]);
  await click('undo');
  await click('undo');
  assert.deepEqual(await entries(), []);
});

test('history includes exactly 366 calendar days newest first, excluding tomorrow', async t => {
  const db = database(t);
  await db.prepare(`WITH RECURSIVE days(n) AS (VALUES(-366) UNION ALL SELECT n+1 FROM days WHERE n<1)
    INSERT INTO entries(day,status) SELECT date(?, n || ' days'), 'skipped' FROM days`).bind(day).run();
  const { entries } = await snapshot(db, now);
  assert.deepEqual(entries.map(e => e.day), Array.from({ length: 366 }, (_, i) =>
    new Date(now - i * 86400000).toISOString().slice(0, 10)));
});
