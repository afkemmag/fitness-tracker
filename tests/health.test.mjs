import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';

test('only GET /health returns public status', async () => {
  const send = (path, method = 'GET') => worker.fetch(new Request('https://example.com' + path, { method }), {});
  assert.deepEqual(await (await send('/health')).json(), { ok: true });
  assert.equal((await send('/health', 'POST')).status, 404);
  assert.equal((await send('/unknown')).status, 404);
});
