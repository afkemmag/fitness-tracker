# Fitness tracker

One Cloudflare Worker, with OCaml compiled to JavaScript by Melange. No hosted services are required to run the checks.

## Local development

Use a Linux shell (WSL on Windows), Node 22.19+ or 24, npm and opam 2.2+.

```sh
opam switch create fitness-tracker 5.3.0
# For subsequent sessions, start here.
eval "$(opam env --switch=fitness-tracker --set-switch)"
opam install -y melange.7.0.0-53
npm ci
npm run check
npm run dev
```

`npm run check` compiles the OCaml modules, runs Node's test runner and bundles the Worker without publishing it. GET `/health` returns a static health response. Rerun `npm run build` after changing OCaml. CI does not deploy or use credentials.
## D1

After installing packages, initialize a disposable **local** database before starting the Worker:

```sh
npx wrangler d1 migrations apply DB --local
```

The all-zero binding is for local use. For deployment, provision a D1 database on Workers Free and supply the actual database ID in a private deployment config. Apply reviewed migrations before routing traffic. Never commit `.dev.vars` or database exports.

## Private dashboard

Set a randomly generated `OWNER_KEY` (at least 32 characters) in `.dev.vars` locally, and as a Worker secret in production. Do not use the Telegram token as the key. Sign in at `/`; sessions expire after seven days or when the key rotates. Use localhost for local development and HTTPS in production. Settings control the weekly goal, IANA time zone, reminder time and opt-in. The history window is 366 days. Telegram changes appear on reload.

`npm run build` also copies pinned HTMX and builds a Lucide sprite from selected icons. The browser needs no CDN. A hosted build needs opam and Melange installed before running the npm build; a Node-only deploy will not compile the OCaml sources. Keep production deploys off PR branches.

## Telegram

Set `TELEGRAM_OWNER_ID` (numeric private user ID), `TELEGRAM_BOT_TOKEN` and `TELEGRAM_WEBHOOK_SECRET` as Worker secrets. Register the HTTPS `/telegram/webhook` endpoint with Telegram `setWebhook`, supplying the same random `secret_token`. Verify `getWebhookInfo` privately and send `/start`. Never log token-bearing URLs. Do not point a preview or test Worker at the production bot.

`/today` shows the current goal. `/done` and Done record 30 minutes. Skip ends the day; Snooze requests a follow-up in 30 minutes. The scheduler checks every five minutes. Reminders start disabled, stop at the weekly target and are silent outside 07:00–22:00 local time. At most one initial and one follow-up slot per day; an uncertain send consumes its slot rather than risking duplicates. Test receipt with your PC off before relying on it.
