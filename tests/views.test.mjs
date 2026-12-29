import test from 'node:test';
import assert from 'node:assert/strict';
import { render } from '../_build/default/app/src/views/dashboard.js';

const view = (page, zone = 'UTC') => render(page, '2027-01-01', '2026-12-28', 2, zone, '18:00', true,
  [['2027-01-01', 'done', 25], ['2026-12-31', 'done', 35]]);

test('weekly and annual totals use distinct boundaries', () => {
  const today = view('today');
  assert.match(today, /Goal met/);
  assert.match(today, /25 min logged/);
  assert.match(today, /Active days<\/dt><dd>1<\/dd>/);
  assert.match(today, /Minutes<\/dt><dd>25<\/dd>/);
  assert.match(today, /Friday, January 1/);
  assert.match(view('history'), /Dec 31, 2026/);
});

test('settings escape attributes and preserve HTMX form targets', () => {
  const html = view('settings', '\"><script>');
  assert.ok(!html.includes('<script>'));
  assert.match(html, /&quot;&gt;&lt;script&gt;/);
  assert.match(html, /hx-post="\/settings" hx-target="#app"/);
});
