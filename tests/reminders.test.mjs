import test from 'node:test';
import assert from 'node:assert/strict';
import { due } from '../src/services/reminders.js';

const today = '2027-01-01';
const at = time => Date.parse(`${today}T${time}:00Z`);
const data = { today, weekStart: '2026-12-28', entries: [],
  settings: { enabled: true, time: '18:00', zone: 'UTC', target: 1 } };

test('bounded reminders respect pauses, quiet hours and snoozes', () => {
  assert.equal(due(data, at('17:55')), 'none');
  assert.equal(due(data, at('18:00')), 'initial');
  assert.equal(due(data, at('19:00')), 'followup');
  assert.equal(due(data, at('20:00')), 'none');
  assert.equal(due({ ...data, settings: { ...data.settings, enabled: false } }, at('18:00')), 'none');
  const snoozed = { ...data, entries: [{ day: today, status: 'snoozed', until: at('18:30') }] };
  assert.equal(due(snoozed, at('18:25')), 'none');
  assert.equal(due(snoozed, at('18:30')), 'followup');
  assert.equal(due(snoozed, at('22:00')), 'none');
  for (const entry of [{ day: today, status: 'skipped' }, { day: '2026-12-31', status: 'done' }]) {
    assert.equal(due({ ...data, entries: [entry] }, at('18:05')), 'none');
  }
});
