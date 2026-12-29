import test from 'node:test';
import assert from 'node:assert/strict';
import { unstable_dev } from 'wrangler';

test('workerd can execute the compiled route', async t => {
  const server = await unstable_dev('src/worker.js', { local: true, port: 0,
    experimental: { disableExperimentalWarning: true }, logLevel: 'error' });
  t.after(() => server.stop());
  const response = await server.fetch('/health');
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
});
