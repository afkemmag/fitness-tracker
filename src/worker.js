import { resolve } from '../_build/default/app/src/core/route.js';
import { tick, webhook } from './integrations/telegram.js';
import { app } from './services/reminders.js';
import { web } from './controllers/web.js';

export default {
  async fetch(request, env) {
    const route = resolve(request.method, new URL(request.url).pathname);
    if (route === 'health') return Response.json({ ok: true });
    if (route === 'telegram') return webhook(request, env, app);
    return web(request, env);
  },
  async scheduled(event, env) {
    await tick(env, event.scheduledTime, app);
  },
};
