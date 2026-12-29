const COOKIE = '__Host-owner';
const TTL = 7 * 24 * 60 * 60;
const bytes = new TextEncoder();
const hex = buffer => Array.from(new Uint8Array(buffer), b => b.toString(16).padStart(2, '0')).join('');
const now = () => Math.floor(Date.now() / 1000);

export function sameOrigin(request) {
  return request.headers.get('Origin') === new URL(request.url).origin;
}

function configured(env) {
  return typeof env.OWNER_KEY === 'string' && env.OWNER_KEY.trim().length >= 32;
}

function readToken(request) {
  const cookies = request.headers.get('Cookie') || '';
  return cookies.split(';').map(c => c.trim()).find(c => c.startsWith(`${COOKIE}=`))
    ?.slice(COOKIE.length + 1).match(/^[a-f0-9]{64}$/)?.[0];
}

// A keyed hash also invalidates existing sessions when the owner key rotates.
async function signingKey(env) {
  return crypto.subtle.importKey('raw', bytes.encode(env.OWNER_KEY),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

async function tokenHash(env, token) {
  return hex(await crypto.subtle.sign('HMAC', await signingKey(env), bytes.encode(token)));
}

function redirect(token = '') {
  return new Response(null, { status: 303, headers: {
    Location: '/', 'Cache-Control': 'no-store',
    'Set-Cookie': `${COOKIE}=${token}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${token ? TTL : 0}`,
  } });
}

function forbidden() {
  return new Response('Forbidden', { status: 403, headers: { 'Cache-Control': 'no-store' } });
}

export async function authorized(request, env) {
  const token = readToken(request);
  if (!token || !configured(env)) return false;
  return Boolean(await env.DB.prepare('SELECT 1 FROM owner_sessions WHERE token_hash = ? AND expires_at > ?')
    .bind(await tokenHash(env, token), now()).first());
}

export async function login(request, env) {
  if (request.method !== 'POST' || !sameOrigin(request) || !configured(env)) return forbidden();
  let key;
  try {
    key = (await request.formData()).get('key');
  } catch {
    return forbidden();
  }
  if (typeof key !== 'string') return forbidden();
  const signer = await signingKey(env);
  const proof = await crypto.subtle.sign('HMAC', signer, bytes.encode(`login:${env.OWNER_KEY}`));
  if (!await crypto.subtle.verify('HMAC', signer, proof, bytes.encode(`login:${key}`))) return forbidden();

  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  const time = now();
  await env.DB.prepare('DELETE FROM owner_sessions WHERE expires_at <= ?').bind(time).run();
  await env.DB.prepare('INSERT INTO owner_sessions (token_hash, expires_at) VALUES (?, ?)')
    .bind(await tokenHash(env, token), time + TTL).run();
  return redirect(token);
}

export async function logout(request, env) {
  if (request.method !== 'POST' || !sameOrigin(request)) return forbidden();
  const token = readToken(request);
  if (token && configured(env)) {
    await env.DB.prepare('DELETE FROM owner_sessions WHERE token_hash = ?')
      .bind(await tokenHash(env, token)).run();
  }
  return redirect();
}
