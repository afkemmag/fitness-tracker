import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';

const lucide = 'node_modules/lucide-static';
const icons = ['activity', 'calendar-days', 'history', 'settings', 'log-out', 'dumbbell',
  'check', 'alarm-clock', 'skip-forward', 'undo-2', 'minus', 'timer', 'arrow-right'];
const symbols = icons.map(name => {
  const svg = readFileSync(`${lucide}/icons/${name}.svg`, 'utf8');
  const paths = svg.match(/<svg[^>]*>([\s\S]*)<\/svg>/)[1];
  return `<symbol id="${name}" viewBox="0 0 24 24">${paths}</symbol>`;
});
writeFileSync('public/icons.svg', `<svg xmlns="http://www.w3.org/2000/svg">${symbols.join('')}</svg>`);
copyFileSync(`${lucide}/LICENSE`, 'public/lucide-license.txt');
copyFileSync('node_modules/htmx.org/dist/htmx.min.js', 'public/htmx.min.js');
