import { resolve } from '../_build/default/app/src/core/route.js';

export default {
  fetch(request) {
    const route = resolve(request.method, new URL(request.url).pathname);
    if (route === 'health') return Response.json({ ok: true });
    return new Response('Not found', { status: 404 });
  },
};
