# Phase 1 — Worker runtime port

> Historical note: the legacy Deno entrypoint and adapters described below were
> removed in the Phase 3D cleanup. The Worker is now the only runtime; see
> [`MIGRATION.md`](MIGRATION.md) for the current setup.

Phase 1 adds a Cloudflare Workers runtime for the existing Hono API while retaining
the Deno entrypoint at `src/server.ts`.

## Runtime layout

- `src/runtime/contracts.ts` defines the runtime-neutral database, KV, mail, and
  error-reporting interfaces.
- `src/runtime/denoDatabase.ts` and `src/runtime/denoKv.ts` keep the existing Deno
  adapters functional.
- `src/runtime/pgDatabase.ts` and `src/runtime/upstashKv.ts` provide the Worker
  Postgres/Hyperdrive and Upstash Redis adapters.
- `src/worker/runtime/` initializes Worker bindings and assembles the shared
  services, controllers, and routes.
- The public health endpoint is `/health-check`; the application API is under
  `/api/*`. The temporary Phase 0 spike routes were removed after Phase 1.
- The Worker `scheduled` handler publishes the two existing daily background
  tasks through QStash. Wrangler's cron is `0 0 * * *` (UTC). Background-task
  routes await their work and return a failure status on errors so QStash can
  retry failed deliveries.

## Local Worker

Start Postgres, Redis, and Qdrant, then copy `.dev.vars.example` to `.dev.vars`
and add the credentials needed for the services you want to exercise:

```sh
docker compose --env-file=docker/.env.development -f docker/docker-compose-dev.yml up -d dev_database dev_redis dev_redis_rest dev_vector_database
cp .dev.vars.example .dev.vars
npm install
npm run dev
```

Wrangler uses the local Hyperdrive connection string in `wrangler.jsonc` and
serves the Worker at `http://localhost:8787`. The local Redis REST proxy listens
on `http://127.0.0.1:8079`; see [PHASE2.md](PHASE2.md) for the KV setup. In local
development, an unset mail provider logs the OTP to the Worker console; QStash
publishing is skipped if `QSTASH_URL` and `QSTASH_TOKEN` are unset.

`ENVIRONMENT=development` is required in `.dev.vars`.

## Deployment configuration

Before deploying, replace the placeholder Hyperdrive ID in `wrangler.jsonc` and
configure the Worker secrets/vars. The full API requires:

- Hyperdrive `HYPERDRIVE` binding to Postgres.
- `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`.
- `JWT_SECRET_KEY`, `VECTOR_DB_HOST`, `VECTOR_DB_PORT`, and the applicable
  `VECTOR_DB_API_KEY`.
- `ENVIRONMENT=production`, `GEMINI_API_KEY`, `MODEL_NAME`, and
  `EMBEDDING_MODEL_NAME` for production inference. `MODEL_NAME` is the Gemini
  generation model; `EMBEDDING_MODEL_NAME` is the Gemini embedding model.
- QStash `QSTASH_URL`, `QSTASH_TOKEN`, both signing keys, and public `SERVER_URL`
  for background jobs.
- Mailjet `MAIL_SENDER_USER`, `MAIL_SENDER_KEY`, and `MAIL_SENDER_PASS`.
- `METRICS_SCRAPPER_TOKEN` and `SENTRY_DSN` as appropriate for production.

The Worker uses Mailjet's HTTP API because Workers cannot open raw SMTP
connections. Stripe wiring remains as in the existing application bootstrap.

## Validation

```sh
npm run typecheck
npm test
deno check src/server.ts
npm run deploy:dry-run
```

To exercise the real Redis adapter, set `UPSTASH_TEST_REDIS_REST_URL` and
`UPSTASH_TEST_REDIS_REST_TOKEN` to a **disposable test database** (not the
Worker's normal Redis database), then run `npm run test:redis`. The test uses a
unique key prefix and removes its test keys afterward.

With the local Redis services running, `npm run test:redis:local` and
`npm run test:kv:local` load `docker/.env.testing` and cover the adapter plus the
KV-backed service flows. See [PHASE2.md](PHASE2.md).

The dry run validates bundling only; it does not deploy or validate live secrets,
the Hyperdrive ID, or external service connectivity.
