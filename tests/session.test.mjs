import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { authorized, login, logout, sameOrigin } from '../src/core/session.js';

const origin = 'https://fitness.example';
const secret = crypto.randomUUID().replaceAll('-', '');
function setup(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(readFileSync(new URL('../migrations/0003.sql', import.meta.url), 'utf8'));
  const DB = { prepare(sql) {
    const stmt = db.prepare(sql);
    return { bind: (...args) => ({ first: () => stmt.get(...args), run: () => stmt.run(...args) }) };
  } };
  return { db, env: { DB, OWNER_KEY: secret } };
}
function post(key = secret, cookie = '', source = origin) {
  return new Request(origin + '/', { method: 'POST', headers: { cookie, ...(source && { origin: source }) },
    body: new URLSearchParams({ key }) });
}
const get = cookie => new Request(origin, { headers: { cookie } });
const cookieOf = response => response.headers.get('set-cookie').split(';')[0];

test('login issues a secure opaque cookie; reads do not write or extend expiry', async t => {
  const { db, env } = setup(t);
  const response = await login(post(), env);
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), '/');
  const header = response.headers.get('set-cookie');
  assert.match(header, /^__Host-[^=]+=[a-f0-9]{64};/);
  for (const flag of ['Secure', 'HttpOnly', 'SameSite=Strict', 'Path=/']) assert.ok(header.split('; ').includes(flag));
  assert.doesNotMatch(header, /Domain=/i);
  assert.match(header, /Max-Age=[1-9]\d*/);
  const cookie = cookieOf(response);
  const row = db.prepare('SELECT * FROM owner_sessions').get();
  assert.ok(row.expires_at > Date.now() / 1000);
  assert.notEqual(row.token_hash, cookie.split('=')[1]);
  const req = get(`other=1; ${cookie}; more=2`);
  assert.equal(await authorized(req, env), true);
  assert.equal(await authorized(req, { ...env, OWNER_KEY: crypto.randomUUID() }), false);
  for (const bad of ['', cookie + 'x', cookie.split('=')[0] + '=' + '0'.repeat(64)]) {
    assert.equal(await authorized(get(bad), env), false);
  }
  assert.equal(db.prepare('SELECT total_changes() AS n').get().n, 1);
  db.exec('UPDATE owner_sessions SET expires_at = unixepoch()');
  assert.equal(await authorized(req, env), false);
  await login(post(), env);
  assert.equal(db.prepare('SELECT count(*) AS n FROM owner_sessions').get().n, 1);
});

test('login fails closed with a generic response', async t => {
  const { db, env } = setup(t);
  for (const [req, config] of [[post(crypto.randomUUID()), env], [post(''), env], [post(), {}],
    [post('a'.repeat(31)), { ...env, OWNER_KEY: 'a'.repeat(31) }],
    [new Request(origin, { method: 'POST', headers: { origin }, body: 'invalid' }), env]]) {
    const response = await login(req, config);
    assert.equal(response.status, 403);
    assert.equal(await response.text(), 'Forbidden');
    assert.equal(response.headers.has('set-cookie'), false);
  }
  assert.equal(db.prepare('SELECT total_changes() AS n').get().n, 0);
});

test('only same-origin POST can log in or revoke a session; logout is scoped', async t => {
  const { env } = setup(t);
  const a = cookieOf(await login(post(), env));
  const b = cookieOf(await login(post(), env));
  assert.notEqual(a, b);
  assert.equal(sameOrigin(post()), true);
  for (const source of ['', 'null', origin + '.evil.example', 'http://fitness.example', origin + ':8443']) {
    assert.equal(sameOrigin(post(secret, a, source)), false);
    for (const action of [login, logout]) assert.equal((await action(post(secret, a, source), env)).status, 403);
  }
  for (const action of [login, logout]) {
    assert.equal((await action(new Request(origin, { headers: { origin, cookie: a } }), env)).status, 403);
  }
  assert.equal(await authorized(get(a), env), true);
  const out = await logout(post('', a), env);
  assert.equal(out.status, 303);
  assert.equal(out.headers.get('location'), '/');
  assert.match(out.headers.get('set-cookie'), /Max-Age=0/);
  assert.equal(await authorized(get(a), env), false);
  assert.equal(await authorized(get(b), env), true);
});
