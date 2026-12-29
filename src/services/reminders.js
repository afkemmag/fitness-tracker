import { due as policy } from '../../_build/default/app/src/domain/reminder.js';
import { localClock, snapshot, record } from '../repositories/tracker.js';
import { count } from './progress.js';

function minutes(time) {
  const [hour, minute] = time.split(':').map(Number);
  return hour * 60 + minute;
}

export function due(data, now) {
  const { settings, entries, today } = data;
  const entry = entries.find(e => e.day === today);
  const clock = localClock(now, settings.zone);
  if (clock.day !== today) return 'none';
  return policy(settings.enabled, count(data) >= settings.target,
    minutes(clock.time), minutes(settings.time), entry?.status ?? 'pending',
    entry?.until > 0 && entry.until <= now);
}

export const app = { snapshot, record, count, due };
