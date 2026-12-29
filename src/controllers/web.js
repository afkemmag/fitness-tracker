import { authorized, login, logout, sameOrigin } from '../core/session.js';
import { snapshot, configure, record } from '../repositories/tracker.js';
import { login as form, page } from '../../_build/default/app/src/views/shell.js';
import { render } from '../../_build/default/app/src/views/dashboard.js';

const pages = new Map([['/', 'today'], ['/history', 'history'], ['/settings', 'settings']]);
const error = (status, message) => new Response(message, { status });
const html = body => new Response(body, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });

async function handle(request, env) {
  const { pathname: path } = new URL(request.url);
  const post = request.method === 'POST';
  if (post && !['/login', '/logout', '/check-in', '/settings'].includes(path)) return error(404, 'Not found');
  if (post && !sameOrigin(request)) return error(403, 'Forbidden');
  if (!post && request.method !== 'GET') return error(405, 'Method not allowed');
  if (post && path === '/login') return login(request, env);
  if (!post && !pages.has(path)) return error(404, 'Not found');
  if (!await authorized(request, env)) {
    if (post || request.headers.has('HX-Request')) {
      return new Response(null, { status: 401, headers: { 'HX-Redirect': '/' } });
    }
    return html(form);
  }
  if (post && path === '/logout') return logout(request, env);
  const now = Date.now();
  if (post) {
    const fields = await request.formData();
    if (path === '/check-in') {
      await record(env.DB, fields.get('day'), fields.get('action'), Number(fields.get('minutes') || 30), now);
    } else if (path === '/settings') {
      const time = fields.get('time');
      if (time < '07:00' || time >= '22:00') return error(400, 'Choose a time from 07:00 to 21:59.');
      await configure(env.DB, { zone: fields.get('zone'), time,
        target: Number(fields.get('target')), enabled: fields.has('enabled') });
    } else return error(404, 'Not found');
  }
  const dest = path === '/check-in' ? '/' : path;
  if (post && !request.headers.has('HX-Request')) return new Response(null, { status: 303, headers: { Location: dest } });
  const { today, weekStart, settings, entries } = await snapshot(env.DB, now);
  const { target, zone, time, enabled } = settings;
  const content = render(pages.get(dest), today, weekStart, target, zone, time, enabled,
    entries.map(({ day, status, minutes }) => [day, status, minutes]));
  return html(request.headers.has('HX-Request') ? content : page(content));
}

export async function web(request, env) {
  let response;
  try {
    response = await handle(request, env);
  } catch (e) {
    if (!(e instanceof RangeError)) throw e;
    if (!request.headers.has('HX-Request')) return error(400, 'Check the date, time zone or workout values.');
    response = html('<main id="app"><p role="alert">Not saved. Check the date, time zone and workout values.</p><a href="/settings">Settings</a> · <a href="/">Today</a></main>');
  }
  const headers = new Headers(response.headers);
  headers.set('Cache-Control', 'private, no-store');
  headers.set('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'");
  headers.set('X-Content-Type-Options', 'nosniff');
  return new Response(response.body, { status: response.status, headers });
}
