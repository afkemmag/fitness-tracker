import test from 'node:test';
import assert from 'node:assert/strict';
import { count } from '../src/services/progress.js';

test('a Monday goal spans the year boundary without counting skips', () => {
  const entries = [
    { day: '2026-12-27', status: 'done' },
    { day: '2026-12-28', status: 'done' },
    { day: '2026-12-31', status: 'skipped' },
    { day: '2027-01-01', status: 'done' },
  ];
  assert.equal(count({ weekStart: '2026-12-28', entries }), 2);
});
