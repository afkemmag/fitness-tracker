import { completed_since } from '../../_build/default/app/src/domain/progress.js';

export function count({ weekStart, entries }) {
  return completed_since(weekStart, entries.filter(e => e.status === 'done').map(e => e.day));
}
