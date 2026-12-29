function configured(env) {
  return env.DB && env.TELEGRAM_BOT_TOKEN && /^[1-9]\d*$/.test(env.TELEGRAM_OWNER_ID);
}

// A timeout may mean Telegram accepted the request. Never release a claim or
// propagate a fetch error containing the token-bearing URL.
async function send(env, app, method, body) {
  try {
    const response = await (app.fetch ?? fetch)(
      `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`,
      { method: 'POST', redirect: 'error', headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body) }
    );
    return response.ok && (await response.json()).ok === true;
  } catch {
    return false;
  }
}

function prompt(env, app, snapshot, heading) {
  const { today, entries, settings } = snapshot;
  const status = entries.find(entry => entry.day === today)?.status ?? 'pending';
  const button = (text, action) => ({ text, callback_data: `${action}:${today}` });
  return send(env, app, 'sendMessage', {
    chat_id: env.TELEGRAM_OWNER_ID,
    text: `${heading}\n${today}: ${status}\nThis week: ${app.count(snapshot)}/${settings.target}`,
    reply_markup: { inline_keyboard: [[
      button('Done', 'done'), button('Skip', 'skip'), button('Snooze 30 min', 'snooze')
    ]] }
  });
}

export async function tick(env, now, app) {
  if (!configured(env)) return false;
  const snapshot = await app.snapshot(env.DB, now);
  const slot = app.due(snapshot, now);
  if (slot !== 'initial' && slot !== 'followup') return false;
  const result = await env.DB.prepare(
    'INSERT INTO telegram_deliveries(day, slot, claimed_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING'
  ).bind(snapshot.today, slot, now).run();
  if (result.meta.changes !== 1) return false;
  const latest = await app.snapshot(env.DB, now);
  if (latest.today !== snapshot.today || app.due(latest, now) !== slot) return false;
  return prompt(env, app, latest, slot === 'initial' ? 'Workout reminder' : 'Workout follow-up');
}

const quiet = () => new Response(null, { status: 204 });

export async function webhook(request, env, app) {
  if (!configured(env) || !env.TELEGRAM_WEBHOOK_SECRET) return quiet();
  if (request.method !== 'POST') return new Response(null, { status: 405 });
  if (request.headers.get('X-Telegram-Bot-Api-Secret-Token') !== env.TELEGRAM_WEBHOOK_SECRET) {
    return new Response(null, { status: 403 });
  }
  const update = await request.json().catch(() => null);
  if (!Number.isSafeInteger(update?.update_id)) return quiet();
  const callback = update.callback_query;
  const message = callback ? callback.message : update.message;
  const sender = callback ? callback.from : message?.from;
  const owner = String(env.TELEGRAM_OWNER_ID);
  if (message?.chat?.type !== 'private' || String(message.chat.id) !== owner ||
      String(sender?.id) !== owner || sender.is_bot) return quiet();

  const match = callback
    ? /^(done|skip|snooze):(\d{4}-\d{2}-\d{2})$/.exec(callback.data)
    : /^\/(start|today|done)(?:@\w+)?$/.exec(message.text?.trim());
  if (!match || (callback && !callback.id)) return quiet();
  const now = Date.now();
  const snapshot = await app.snapshot(env.DB, now);
  const result = await env.DB.prepare(
    'INSERT INTO telegram_updates(update_id, claimed_at) VALUES (?, ?) ON CONFLICT DO NOTHING'
  ).bind(update.update_id, now).run();
  if (result.meta.changes !== 1) return quiet();

  const [, action, day] = match;
  if (action === 'start' || action === 'today') {
    await prompt(env, app, snapshot, 'Workout check-in');
  } else {
    const stale = callback && day !== snapshot.today;
    if (!stale) await app.record(env.DB, snapshot.today, action, 30, now);
    const text = stale ? 'Expired. Send /today for a new check-in.' :
      { done: 'Workout logged.', skip: 'Skipped today.', snooze: 'Snoozed for 30 minutes.' }[action];
    if (callback) {
      await send(env, app, 'answerCallbackQuery', { callback_query_id: callback.id, text });
    } else {
      await send(env, app, 'sendMessage', { chat_id: owner, text });
    }
  }
  return quiet();
}
