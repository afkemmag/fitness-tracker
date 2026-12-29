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
