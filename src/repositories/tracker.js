export function localClock(now, zone) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  const p = Object.fromEntries(formatter.formatToParts(now).map(({ type, value }) => [type, value]));
  return { day: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

export async function configure(db, { zone, time, target, enabled }) {
  if (typeof zone !== 'string' || !zone || /^[+-]/.test(zone)) throw new RangeError('Invalid time zone');
  new Intl.DateTimeFormat('en-US', { timeZone: zone }); // Throws for unknown IANA zones.
  if (typeof time !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new RangeError('Invalid time');
  if (!Number.isInteger(target) || target < 1 || target > 7) throw new RangeError('Invalid target');
  if (typeof enabled !== 'boolean') throw new TypeError('Invalid enabled flag');
  await db.prepare('UPDATE settings SET zone = ?, time = ?, target = ?, enabled = ? WHERE id = 1')
    .bind(zone, time, target, Number(enabled)).run();
}

export async function snapshot(db, now = Date.now()) {
  const settings = await db.prepare('SELECT zone, time, target, enabled FROM settings WHERE id = 1').first();
  const { day: today } = localClock(now, settings.zone);
  // Use UTC for calendar arithmetic on the local date, independent of DST.
  const monday = new Date(today + 'T00:00:00Z');
  monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
  const weekStart = monday.toISOString().slice(0, 10);
  const { results: entries } = await db.prepare(`
    SELECT day, status, minutes, until FROM entries
    WHERE day BETWEEN date(?, '-365 days') AND ? ORDER BY day DESC
  `).bind(today, today).all();
  return { today, weekStart, settings: { ...settings, enabled: Boolean(settings.enabled) }, entries };
}

export async function record(db, day, action, minutes = 30, now = Date.now()) {
  const { zone } = await db.prepare('SELECT zone FROM settings WHERE id = 1').first();
  if (day !== localClock(now, zone).day) throw new RangeError('Expected today in configured time zone');
  if (action === 'undo') {
    await db.prepare('DELETE FROM entries WHERE day = ?').bind(day).run();
    return;
  }
  if (!['done', 'skip', 'snooze'].includes(action)) throw new RangeError('Invalid action');
  if (action === 'done' && (!Number.isSafeInteger(minutes) || minutes <= 0 || minutes > 1440)) throw new RangeError('Invalid minutes');
  const status = { done: 'done', skip: 'skipped', snooze: 'snoozed' }[action];
  const until = action === 'snooze' ? now + 30 * 60_000 : 0;
  // Resolve competing clicks atomically; only an expired snooze can be renewed.
  await db.prepare(`
    INSERT INTO entries (day, status, minutes, until) VALUES (?, ?, ?, ?)
    ON CONFLICT(day) DO UPDATE SET
      status = excluded.status, minutes = excluded.minutes, until = excluded.until
    WHERE entries.status <> 'done' AND (entries.status <> excluded.status
      OR (entries.status = 'snoozed' AND entries.until <= ?))
  `).bind(day, status, action === 'done' ? minutes : 0, until, now).run();
}
