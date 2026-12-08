# Mecha Agent — Cloudflare Workers Migration Handoff

Last updated: **2026-12-07**
Target branch: **`migration/cloudflare-workers`**
Merged state: **`1aa46f2`** (`Merge review fixes and Redis KV phase into migration/cloudflare-workers`)
Phase 3 state: **complete** — items A–D are done.
Phase 3D state: **complete and uncommitted** — the legacy Deno runtime and its dependencies were removed; the cleanup awaits review.
Phase 4 state: **complete** — the Vitest/Node suite and the `wrangler dev` e2e harness are committed as `c3521e5`; CI/deploy use Node 22, Docker Compose, dbmate, and Wrangler.
Staging Worker: **`mecha-agent-server-staging`** at `https://mecha-agent-server-staging.abdulrhmangoni.workers.dev`, deployed with the provisioned Hyperdrive config and its own Worker secrets.
Runtime status: **Cloudflare Workers in staging; the old Deno Deploy deployment still serves production.** The repository contains only the Worker runtime and Node tooling. Production infrastructure, the data migration, and the DNS cutover remain operator-managed.
Progress: **all code phases and staging verification are complete; production rollout remains.**

This document is the master handoff for the migration. It is written for an agent or engineer starting with a fresh context. Deeper implementation notes live in:

- [`PHASE0.md`](PHASE0.md) — Worker scaffold and spike history
- [`PHASE1.md`](PHASE1.md) — runtime port and Worker deployment configuration
- [`PHASE2.md`](PHASE2.md) — Upstash Redis KV adapter, local Redis, and KV tests
- [`PHASE3.md`](PHASE3.md) — instruction batch cap and Node mail templating

> **Do not commit `.dev.vars`, `docker/.env.development`, or any real credentials.** Use `.dev.vars.example`, `docker/.env.example`, and `docker/.env.testing` as templates. The test credentials in `docker/.env.testing` are local-only placeholders.

---

## 1. Status at a glance

| Phase                                             | Status          | Summary                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------------------------- | --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Phase 0 — Scaffold + spike                        | **Complete**    | Worker toolchain, `wrangler.jsonc`, Node/Vitest setup, health route, and external-service spike. The temporary `/spike` routes were removed after Phase 1.                                                                                                                                                                                   |
| Phase 1 — Runtime port                            | **Complete**    | The shared Hono API runs on Workers through runtime-neutral adapters. The legacy Deno entrypoint was removed in the Phase 3D cleanup.                                                                                                                                                                                                         |
| Phase 2 — Redis KV                                | **Complete**    | `UpstashKvStore` replaces the legacy KV adapter for the Worker; local Redis test infrastructure and KV-backed flow tests are in place.                                                                                                                                                                                                       |
| Phase 3 — Async correctness + third-party cleanup | **Complete**    | Cron, streamed-completion draining, QStash cleanup, the instruction batch cap, Node mail templating with runtime `CLIENT_URL` substitution, and the Deno dependency/code removal are done. Qdrant Cloud, Gemini streaming, Mailjet, QStash, UploadThing, and Sentry were verified on the staging Worker.                                       |
| Phase 3D — Deno removal                           | **Complete**    | Removed the legacy Deno entrypoints/adapters, Deno scripts and config, the Deno Docker image, and all Deno-only packages. Local development now runs `wrangler dev` on the host against Docker services and host Ollama.                                                                                                                     |
| Phase 4 — Tests + CI                              | **Complete**    | Vitest/Node tests, a Node e2e harness that boots `wrangler dev`, and CI/deploy on Node 22, Docker Compose, dbmate, and Wrangler.                                                                                                                                                                                                              |
| Phase 5 — Staging + cutover                       | **In progress** | The staging Worker is deployed and verified (§6.4). Production Hyperdrive/Upstash/Worker provisioning, production secrets, the operator-managed data migration, a production smoke test, DNS cutover, monitoring/rollback, and Deno Deploy decommission remain.                                                                               |

The merge includes the Phase 1 review fixes and all Phase 2 work. Phase 3 items A and B are committed on top of it as `1e47ada`; item C was verified against the staging Worker on 2026-12-04. Phase 4 is committed as `c3521e5`, and the Phase 3D cleanup is uncommitted. Nothing has been pushed.

---

## 2. Target architecture (as built)

```text
HTTP client
  └─ Cloudflare Worker entrypoint: src/worker.ts
       ├─ Sentry.withSentry(...)
       ├─ fetch: Hono app in src/worker/app.ts
       │    ├─ GET /health-check
       │    └─ ALL /api, /api/*
       │         └─ buildWorkerApp(env, lifecycle)
       │              ├─ initializeWorkerEnv(env)
       │              ├─ bootstrapWorkerConfigurations(env, lifecycle)
       │              │    ├─ pg Client (Hyperdrive connectionString)
       │              │    ├─ UpstashKvStore (REST URL + token)
       │              │    ├─ QdrantClient
       │              │    ├─ UTApi (UploadThing)
       │              │    ├─ Gemini or Ollama LLM/embedding clients
       │              │    ├─ QStash client
       │              │    └─ WorkerMailsSender (Mailjet HTTP)
       │              ├─ shared services/controllers/routes
       │              └─ Hono application.fetch(request, env, ctx)
       │         └─ ctx.waitUntil(lifecycle.close())
       │              └─ drain deferred stream work, then pgClient.end()
       └─ scheduled: cron "0 0 * * *"
            └─ runScheduledTasks(env) → QStash enqueue
                 └─ POST /api/background-tasks on the Worker
```

Important naming distinction:

- `src/worker.ts` is the **Worker** entrypoint.
- `src/worker/app.ts` is the **Worker** Hono app (`/health-check` + `/api/*` proxy).

The Worker builds the application and its database/Redis clients **per request**. Hyperdrive handles connection pooling; do not reintroduce a module-level `pg` pool or a shared request-scoped client.

---

## 3. Completed work

### 3.1 Phase 0 — Worker scaffold + spike

Completed:

- Added the Node/npm/Wrangler toolchain: `package.json`, `tsconfig.json`, `wrangler.jsonc`, `vitest.config.ts`, `.dev.vars.example`.
- Added the Worker entrypoint (`src/worker.ts`) and a health route at `/health-check`.
- Configured:
  - `compatibility_date: "2026-12-03"`
  - `compatibility_flags: ["nodejs_compat"]`
  - Worker name `mecha-agent-server`
  - Daily cron trigger `0 0 * * *`
  - Workers Logs observability
- Verified the Worker toolchain with `wrangler dev` and `wrangler deploy --dry-run`.
- Used temporary `/spike/*` routes during Phase 0 to exercise Postgres/Hyperdrive, Qdrant, Gemini streaming, UploadThing, and Sentry.
- **Removed all `/spike` routes, the `PHASE0_SPIKE_TOKEN` binding, `src/worker/spikes.ts`, spike tests, and stale documentation** after Phase 1. The public surface is now only:
  - `GET /health-check`
  - `/api` and `/api/*`

Bundle size after the Phase 3D cleanup:

```text
Total Upload: 3231.08 KiB / gzip: 588.22 KiB
```

### 3.2 Phase 1 — Runtime port

Completed:

- **Runtime-neutral contracts** in `src/runtime/contracts.ts`:
  - `KVStore` / `KVAtomic`
  - `DatabaseClient` / `DatabaseTransaction`
  - `MailsSender`
  - Query option/result types
- **Postgres adapter** in `src/runtime/pgDatabase.ts`:
  - Uses `pg.Client` (not `Pool`) because Hyperdrive owns pooling in production.
  - Idempotent `connect()`; `end()` waits for the connection attempt and closes the client.
  - `queryObject()` supports the existing options object and tagged-string style.
  - Normalizes `rowCount` to `0` when `pg` returns `null`.
  - Optional snake_case → camelCase row mapping via `toCamelCaseRow()`.
  - Transactions share the request client and implement `BEGIN` / `COMMIT` / `ROLLBACK`.
- **Worker bootstrap and lifecycle**:
  - `src/worker/runtime/app.ts` builds services, controllers, middlewares, and routes per request.
  - `src/worker/runtime/configurations.ts` initializes env, validates production bindings, and creates the request clients.
  - `src/worker/runtime/lifecycle.ts` tracks deferred work. The database is closed only after streamed chat completions finish.
  - Bootstrap errors close the lifecycle before rethrowing.
- **Streaming correctness**:
  - `src/helpers/chatResponseHandler.ts` exposes the stream and passes its completion promise to `onStreamCompletion`.
  - Google, Ollama, and mock LLM clients forward the completion hook.
  - `bootstrapLLMClient` in the Worker registers completions with `lifecycle.defer()`.
- **Runtime replacements**:
  - JWT uses `jose`.
  - Sentry uses `@sentry/cloudflare` in `src/worker/sentry.ts`.
  - The Worker mail sender (`src/worker/runtime/mailsSender.ts`) uses Mailjet's HTTP API; it logs the OTP in development when mail credentials are absent.
  - Environment parsing is initialized explicitly from Worker bindings.
- **Phase 1 review fixes** merged in `0272aed`:
  - Single request-scoped `pg` client with correct connect/close behavior.
  - Deferred stream completion before database shutdown.
  - Scheduled handler throws when QStash rejects an enqueue, so the cron invocation fails visibly and QStash can retry.
  - Health response reads the Worker environment without an `"unknown"` fallback.
  - Phase 0 spike surface removed.
- **Legacy Deno runtime preserved during the port** (removed later in Phase 3D):
  - `src/server.ts`, `src/app.ts`, `src/denoCron.ts`, `src/runtime/denoDatabase.ts`, `src/runtime/denoKv.ts`, and `src/configurations/denoKvStoreClient.ts` stayed in place until the Worker path was verified.
  - The Deno app used the same shared services/controllers/routes and its own adapters.

### 3.3 Phase 2 — Redis KV

Completed:

- **Adapter** in `src/runtime/upstashKv.ts`:
  - `get`, `getMany`, `set` (millisecond TTL via Redis `PX`), `delete`.
  - Prefix listing with `SCAN` + `MGET`.
  - `getMany` and scan-page reads batch `MGET` in groups of **100** so a large key set cannot exceed Upstash REST limits.
  - Atomic `sum`, `set`, and `delete` through `MULTI`/`EXEC`; commit reports command errors.
  - Counters use `INCRBY`; `bigint` values are restricted to JavaScript safe integers.
- **Key/value codec** in `src/runtime/kvCodec.ts`:
  - Structured legacy KV keys become `kv:` + JSON strings.
  - Prefix matching escapes Redis glob metacharacters, so `["inferences"]` does not match `["inferences-old"]`.
  - JSON values carry a `j:` marker; counter values remain plain integers for `INCRBY`.
  - Nested bigints round-trip through a `{ "__bigint": "..." }` marker.
- **Call sites migrated**:
  - OTP storage, TTL, verification, and atomic consume (`AuthService`).
  - Failed-login counters and lockout (`AuthService`).
  - Inference quotas (`InferencesMiddleware`).
  - Traffic metrics and Prometheus rendering (`MetricsMiddleware`, `MetricsController`).
  - Stripe customer/subscription mappings (`stripePaymentGatewayClient`).
  - Published-agent cache (`AgentsService`).
  - Weekly inference rollover and `delete_user_legacy` (`BackgroundTasksService`).
  - User cleanup enqueue via QStash (`UsersService`).
- **Local Redis infrastructure**:
  - `docker/docker-compose-dev.yml`: `dev_redis` (`6379`) + `dev_redis_rest` (`127.0.0.1:8079`).
  - `docker/docker-compose-test.yml`: `testing_redis` (`10004`) + `testing_redis_rest` (`127.0.0.1:8078`).
  - Both use `hiett/serverless-redis-http` as an Upstash-compatible REST proxy.
  - Local tokens are placeholders and must never be reused outside local development.
- **Tests** under `tests/phase2/`:
  - `kvCodec.test.ts` — 8 codec tests.
  - `upstashKv.test.ts` — 5 adapter unit tests, including MGET chunking and scan-page chunking.
  - `upstashKv.integration.test.ts` — 3 live adapter tests (round-trip, TTL, prefix scan); skipped without test Redis credentials.
  - `kvFlows.integration.test.ts` — 8 KV-backed service-flow tests:
    - OTP storage/TTL/atomic consume
    - Login lockout and cleanup
    - Inference quota and skipped/failed responses
    - Metrics and Prometheus rendering
    - Stripe mappings
    - Published-agent cache publish/unpublish/rollback
    - Weekly inference rollover
    - `delete_user_legacy`
  - Tests use unique e-mail addresses/agent IDs and clean up their keys. The adapter integration test uses a throwaway key prefix.
- **Bug fix**: `InferencesMiddleware` previously checked `c.res.status > 299 && c.res.status < 200`, which is impossible; failed inferences were counted against the quota. It now skips non-2xx responses with `c.res.status < 200 || c.res.status > 299`.
- **Live Worker validation** passed for OTP/signup/login, login lockout, metrics, published-agent publish/unpublish cache, quota `429`, and no increment for skipped/no-dataset responses. Full dataset-backed inference was not run because local Ollama/Qdrant were not running; the accounting path is covered by the integration test.

### 3.4 Phase 3 — async correctness (complete)

Implemented on top of the merge in `1e47ada` (details in [`PHASE3.md`](PHASE3.md)):

- **Instruction batch cap (A).** `src/constant/instructions.ts` defines
  `maxInstructionsPerBatch = 20` and the shared, operation-specific error
  message. The insert and update validators reject oversized batches with `413`
  before schema parsing, and `VectorDatabaseService.insert`/`.update` throw
  `RangeError` for the same limit before any embedding work, so non-HTTP callers
  cannot embed an unbounded batch either. Empty and malformed batches keep their
  existing `400`.
- **Node mail-template generator (B).** `scripts/bundleHtmlMailsTemplates.ts`
  now runs on Node (`juice` + `@minify-html/node`, `node:fs/promises`, `Buffer`)
  instead of Deno and `@minify-html/deno`. It is exposed as
  `npm run bundle-html-mails-templates`.
  The generated `.min.ts` is byte-identical to the previous Deno output.
- **Runtime `CLIENT_URL` substitution (B).** The bundled template keeps
  `{APP_URL}`; `createOneTimePasswordMail` substitutes `CLIENT_URL` from the
  runtime bindings at send time and trims a trailing slash. `CLIENT_URL` is part
  of the shared env schema, `WorkerEnv`, the required production binding list,
  and `.dev.vars.example`.
- **Tests.** `tests/phase3/instructionsBatchSize.test.ts` and
  `tests/phase3/mailTemplates.test.ts` cover the cap boundaries and the mail
  templating contract.

Live third-party verification (C) ran against the staging Worker on 2026-12-04,
after the staging secrets were set and the staging database was migrated:

- Qdrant Cloud over TLS, Gemini streaming, Mailjet OTP delivery, QStash
  publishing plus signature verification on `POST /api/background-tasks`,
  UploadThing deletes, and Sentry error capture all passed.
- Verification surfaced one bug: the sign-up guard in `AuthController` tested
  the `authResponsesMessages.notVerifiedEmail` constant instead of the service
  result, so an existing unverified account always took that branch. It now
  checks `result.notVerifiedEmail`.

Phase 3 is complete. Item D (removing Deno-only packages and code) is complete as
part of the Phase 3D cleanup below. The
instruction _update_ route remains unbounded and has the same
sequential-embedding cost profile as insert; cap it before accepting larger
update batches.

### 3.5 Phase 4 — Tests + CI (complete)

- **Vitest suites.** `tests/unit/`, `tests/phase1/`–`tests/phase3/`, and
  `tests/e2e/` all run under Vitest. The old `tests/integration/index.test.ts`
  (which contained only an empty suite) was removed. The 24 e2e files keep their
  existing nested-describe composition and run through `tests/e2e/index.test.ts`.
- **Node test helpers.** `tests/helpers/testDatabase.ts` is a small `pg` client
  wrapper that preserves the tagged-template/options-object API the tests used
  from the old Deno Postgres driver. `tests/helpers/mechaTester.ts` initializes
  the shared env snapshot from `process.env` and targets `E2E_BASE_URL`.
- **Legacy Deno KV adapter test removed.** The in-memory `Deno.Kv` fake and the
  `types/deno-kv.d.ts` shim were deleted together with the adapter in Phase 3D.
- **Node e2e harness.** `tests/e2e/globalSetup.ts` starts the test Docker
  services, waits for Postgres/Qdrant/Redis REST, runs `dbmate up
  --no-dump-schema`, and boots `wrangler dev --env testing` on port 8787. It
  terminates the Wrangler process group and the containers on teardown.
  `vitest.e2e.config.ts` runs the HTTP suite plus the live Redis integration
  suites in one serial pass.
- **Worker test env.** `wrangler.jsonc` gained an `env.testing` block with a
  Hyperdrive `localConnectionString` for the test Postgres instance, and
  `.dev.vars.testing` holds local-only Worker bindings.
- **Deno test scripts removed.** `tests/scripts/*` (`setUpTestingEnvironment`,
  `runTests`, `stopTesting`), `tests/bootstrapTestingConfigs.ts`, and the
  `testing_server` Compose service are gone. Tests run through npm only.
- **CI.** `.github/workflows/ci-cd.yml` runs Node 22, `npm ci`, typecheck,
  `npm test`, `npm run test:e2e`, and a Wrangler dry-run. Path filters include
  the Node, Docker, Wrangler, and test configuration files.
- **Deploy.** `.github/workflows/deploy.yml` uses `cloudflare/wrangler-action@v3`
  with per-environment migrations and secrets: staging on `main`, production on
  `v*` tags or manual dispatch.

### 3.6 Phase 3D — Deno removal (complete)

- Deleted the legacy Deno entrypoints and runtime adapters: `src/server.ts`,
  `src/app.ts`, `src/denoCron.ts`, `src/sentry.ts`,
  `src/configurations/bootstrap.ts`,
  `src/configurations/denoKvStoreClient.ts`,
  `src/runtime/denoDatabase.ts`, `src/runtime/denoKv.ts`, and
  `src/services/MailsSenderService.ts`.
- Deleted `deno.json`, `deno.lock`, `docker/ServerDockerfile`, and
  `docker/.dockerignore`; removed the `dev_server` and `dev_kv_data` Compose
  services.
- Removed the Deno-only dependencies `@deno/kv`, `@sentry/deno`, `nodemailer`,
  `node-mailjet`, and `@types/nodemailer`.
- Converted the maintenance scripts to Node: `scripts/migration.ts` shells out
  to `dbmate`, `scripts/initVectorDatabase.ts` uses the Qdrant HTTP API, and
  `scripts/pullModels.ts` calls the host Ollama API.
- Local development now runs `wrangler dev` on the host against Docker services
  and a host-installed Ollama.

---

## 4. Key files

| File                                                  | Purpose                                                                                                                                         |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/worker.ts`                                       | Worker entrypoint; Sentry wrapper; `fetch` + `scheduled`.                                                                                       |
| `src/worker/app.ts`                                   | Worker Hono app: `/health-check` and `/api/*` proxy.                                                                                            |
| `src/worker/runtime/app.ts`                           | Per-request Worker application bootstrap.                                                                                                       |
| `src/worker/runtime/configurations.ts`                | Worker clients, production binding checks, QStash/Mailjet/Qdrant setup.                                                                         |
| `src/worker/runtime/env.ts`                           | Converts Hyperdrive connection data into shared `DB_*` env values.                                                                              |
| `src/worker/runtime/lifecycle.ts`                     | Deferred work + database shutdown ordering.                                                                                                     |
| `src/worker/runtime/mailsSender.ts`                   | Mailjet HTTP sender used by the Worker.                                                                                                         |
| `src/worker/scheduled.ts`                             | Cron handler; publishes daily tasks through QStash.                                                                                             |
| `src/runtime/contracts.ts`                            | Runtime-neutral DB/KV/mail interfaces.                                                                                                          |
| `src/runtime/pgDatabase.ts`                           | Worker Postgres adapter over `pg`.                                                                                                              |
| `src/runtime/upstashKv.ts`                            | Worker Upstash Redis KV adapter.                                                                                                                |
| `src/runtime/kvCodec.ts`                              | Legacy-KV-style key/value encoding for Redis.                                                                                                   |
| `src/constant/instructions.ts`                        | Instruction batch cap (`maxInstructionsPerBatch = 20`) and shared, operation-specific limit message.                                             |
| `src/helpers/createOneTimePasswordMail.ts`            | Renders the bundled OTP mail; substitutes `CLIENT_URL` at send time.                                                                            |
| `scripts/bundleHtmlMailsTemplates.ts`                 | Node mail-template bundler (`juice` + `@minify-html/node`).                                                                                     |
| `scripts/migration.ts`                                | Runs `dbmate` with the local or environment-supplied database URL.                                                                              |
| `scripts/initVectorDatabase.ts`                       | Creates the Qdrant collection and payload indexes.                                                                                              |
| `scripts/pullModels.ts`                               | Pulls the configured LLM and embedding models into host Ollama.                                                                                 |
| `src/services/bootstrap.ts`                           | Shared service graph; accepts runtime-specific clients.                                                                                         |
| `src/helpers/chatResponseHandler.ts`                  | Streamed response + completion tracking.                                                                                                        |
| `src/middlewares/InferencesMiddleware.ts`             | Inference quota and accounting.                                                                                                                 |
| `src/services/BackgroundTasksService.ts`              | Daily cleanup, rollover, and user-legacy cleanup.                                                                                               |
| `wrangler.jsonc`                                      | Worker names (`mecha-agent-server`, plus `mecha-agent-server-staging` under `env.staging`), entry, compatibility, cron, and Hyperdrive binding. |
| `tests/phase1/`                                       | Worker health, pg mapping, lifecycle/scheduled safety.                                                                                          |
| `tests/phase2/`                                       | KV codec, adapter, live adapter, and service-flow tests.                                                                                        |
| `tests/phase3/`                                       | Instruction insert/update batch cap and mail-template tests.                                                                                    |
| `PHASE0.md` / `PHASE1.md` / `PHASE2.md` / `PHASE3.md` | Detailed phase notes.                                                                                                                           |

---

## 5. Local development

### 5.1 Worker

Prerequisites: Node.js `>=22.12.0`, npm, Docker, and a host-installed Ollama.

```sh
npm install
cp docker/.env.example docker/.env.development
cp .dev.vars.example .dev.vars
```

The Docker Compose file runs Postgres, Qdrant, Redis, Redis REST, QStash, the
observability containers, and the Stripe CLI. Ollama runs on the host so
`wrangler dev` can reach it at `http://127.0.0.1:11434`.

Start the services, migrate the database, create the Qdrant collection, and pull
the models:

```sh
npm run dev:services
npm run db:migrate
npm run db:init-vector
npm run models:pull
```

Then:

```sh
npm run dev
```

Wrangler serves the Worker at `http://localhost:8787`. It uses the local Hyperdrive connection string in `wrangler.jsonc` and the local Redis REST proxy on `127.0.0.1:8079`.

Local behavior:

- `ENVIRONMENT=development` is required.
- Unset mail credentials log the OTP to the Worker console instead of sending mail.
- QStash publishing is skipped when `QSTASH_URL`/`QSTASH_TOKEN` are unset; a manually invoked cron will then fail with the enqueue error.
- The local Upstash proxy is not suitable for staging or production.
- The scheduled trigger does not fire automatically in local development; use the Wrangler local explorer or `/cdn-cgi/local/scheduled` to invoke it manually.

Stop the Docker services with `npm run dev:stop`; stop Wrangler with `Ctrl+C`.

### 5.2 Deno (removed)

The legacy Deno runtime, its entrypoints, adapters, tasks, lockfile, and Docker
image were removed in Phase 3D. `wrangler dev` is the only local runtime; the
Worker is the only deployment target.

### 5.3 Local configuration files

| File                      | Committed?      | Use                                             |
| ------------------------- | --------------- | ----------------------------------------------- |
| `.dev.vars.example`       | Yes             | Template for Worker local bindings.             |
| `.dev.vars`               | No (gitignored) | Actual local Worker values.                     |
| `docker/.env.example`     | Yes             | Template for Docker services and Node scripts.  |
| `docker/.env.development` | No (gitignored) | Actual local service/script values.             |
| `docker/.env.testing`     | Yes             | Local-only test values; no real secrets.        |

---

## 6. Configuration reference

### 6.1 Worker bindings and variables

Set these through `.dev.vars` locally and through Wrangler secrets/vars in deployed environments.

| Variable                                                                                 | Required in production           | Notes                                                                  |
| ---------------------------------------------------------------------------------------- | -------------------------------- | ---------------------------------------------------------------------- |
| `HYPERDRIVE`                                                                             | Yes                              | Hyperdrive binding; `connectionString` is passed to `pg`.              |
| `ENVIRONMENT`                                                                            | Yes                              | `development`, `testing`, or `production`.                             |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`                                    | Yes                              | Upstash Redis REST credentials.                                        |
| `JWT_SECRET_KEY`                                                                         | Yes                              | Must match the client's auth secret.                                   |
| `GEMINI_API_KEY`                                                                         | Yes                              | Production LLM/embeddings.                                             |
| `MODEL_NAME` / `EMBEDDING_MODEL_NAME`                                                    | Yes                              | Gemini model names in production.                                      |
| `VECTOR_DB_HOST` / `VECTOR_DB_PORT` / `VECTOR_DB_API_KEY`                                | Host yes; port/key as applicable | Qdrant.                                                                |
| `OBJECT_STORAGE_ACCESS_TOKEN`                                                            | Yes                              | UploadThing token.                                                     |
| `QSTASH_URL` / `QSTASH_TOKEN`                                                            | Yes                              | Background task publishing.                                            |
| `QSTASH_CURRENT_SIGNING_KEY` / `QSTASH_NEXT_SIGNING_KEY`                                 | Yes                              | Background route signature verification.                               |
| `SERVER_URL`                                                                             | Yes                              | Public Worker origin used by QStash.                                   |
| `CLIENT_URL`                                                                             | Yes                              | Public web client origin substituted into OTP mail links at send time. |
| `MAIL_SENDER_USER` / `MAIL_SENDER_PASS` / `MAIL_SENDER_KEY`                              | Yes                              | Mailjet HTTP credentials.                                              |
| `METRICS_SCRAPPER_TOKEN`                                                                 | As needed                        | Prometheus scraping.                                                   |
| `SENTRY_DSN`                                                                             | As needed                        | Error reporting.                                                       |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `PRO_SUBSCRIPTION_PRICE_ID`, redirect URLs | Optional                         | Stripe remains wired but optional.                                     |

`bootstrapWorkerConfigurations()` fails fast in production when the required bindings are missing. The current check list is in `src/worker/runtime/configurations.ts`.

### 6.2 Local service variables

`docker/.env.development` configures Docker Compose and the Node maintenance
scripts: `DB_*` for Postgres, `VECTOR_DB_*` for Qdrant, and
`OLLAMA_HOST`/model names for `npm run models:pull`. Worker bindings belong in
`.dev.vars`; the e2e suites load `docker/.env.testing`.

`CLIENT_URL` is consumed at **send time** by `src/helpers/createOneTimePasswordMail.ts`. The committed template keeps the `{APP_URL}` placeholder; an unset value leaves the placeholder in place (surfacing the misconfiguration) instead of baking a relative link. The Worker requires `CLIENT_URL` in production.

### 6.3 Validation snapshot (2026-12-06, post-cleanup)

| Command                  | Result                          |
| ------------------------ | ------------------------------- |
| `npm run typecheck`      | Passed                          |
| `npm test`               | 30 passed, 11 skipped (10 files) |
| `npm run test:e2e`       | 79 passed (3 files)             |
| `npm run deploy:dry-run` | 3,231.08 KiB / 588.22 KiB gzip  |
| `wrangler dev` health    | `{"status":"ok","runtime":"cloudflare-workers","environment":"development"}` |
| `git diff --check`       | Passed                          |
| Both Compose config checks | Passed                        |

The 11 skipped Vitest tests are the live Redis suites, which require `UPSTASH_TEST_REDIS_REST_URL` and `UPSTASH_TEST_REDIS_REST_TOKEN`. `npm run test:kv:local` starts from `docker/.env.testing` and expects `testing_redis`/`testing_redis_rest` to be running.

### 6.4 Staging verification (2026-12-04)

Run by the operator against `https://mecha-agent-server-staging.abdulrhmangoni.workers.dev`
(`npx wrangler deploy --env staging`) after the staging secrets were set and
the staging database was migrated with `dbmate`:

| Check                                   | Result |
| --------------------------------------- | ------ |
| Qdrant Cloud (host, port, API key, TLS) | Passed |
| Gemini streaming                        | Passed |
| Mailjet HTTP delivery (OTP mail)        | Passed |
| QStash publish + signature verification | Passed |
| UploadThing deletes                     | Passed |
| Sentry error reporting                  | Passed |

These checks need deployed infrastructure and real third-party credentials, so
they are separate from the local snapshot above. Stripe was not part of this
pass because it is disabled.

---

## 7. Remaining work

### 7.1 Phase 3 — Async correctness + third-party cleanup (complete)

All Phase 3 items are done:

- [x] Worker cron trigger (`wrangler.jsonc`) and `scheduled` handler.
- [x] Scheduled tasks published through QStash.
- [x] Streamed chat completions drained before the request database closes.
- [x] `kv.enqueue` replaced with QStash for `delete_user_legacy` and scheduled tasks.
- [x] Worker-specific Mailjet HTTP sender; no raw SMTP in the Worker path.
- [x] **A. Bulk instruction inserts and updates are capped.**
      `maxInstructionsPerBatch = 20` is enforced in both validators (413 with an
      operation-specific message) and again in `VectorDatabaseService.insert` and
      `.update` (`RangeError` before any retrieval or embedding work).
      `tests/phase3/instructionsBatchSize.test.ts` covers the boundaries.
- [x] **B. Mail templating runs on Node with runtime `CLIENT_URL`.** The
      generator uses `node:fs/promises`, `juice`, and `@minify-html/node`, and is
      exposed as `npm run bundle-html-mails-templates`. The committed template
      keeps `{APP_URL}`; `createOneTimePasswordMail`
      substitutes `CLIENT_URL` at send time and trims a trailing slash. `CLIENT_URL`
      is part of the shared env schema, `WorkerEnv`, the required production
      bindings, and `.dev.vars.example`. `tests/phase3/mailTemplates.test.ts` keeps
      the generated module in sync.
- [x] **C. Live third-party verification.** Exercised against the staging Worker
      `mecha-agent-server-staging` after the staging secrets were set and the
      staging database was migrated: Qdrant Cloud over TLS, Gemini streaming,
      Mailjet OTP delivery, QStash publishing with signature verification on
      `POST /api/background-tasks`, UploadThing deletes, and Sentry error capture
      all passed. Stripe stays out of scope until it is re-enabled. The pass also
      fixed the `AuthController` sign-up guard, which now checks
      `result.notVerifiedEmail` instead of the message constant.

Item D is complete: the Deno runtime and the packages it used were removed in
Phase 3D (§3.6). The Worker uses `WorkerMailsSender`, `@sentry/cloudflare`,
`pg`, and `UpstashKvStore` instead; `juice` and `@minify-html/node` remain as
Node devDependencies for the mail-template bundler.

The instruction _update_ route shares the same cap:
`updateInstructionsInputValidator` returns `413` for more than 20 entries, and
`VectorDatabaseService.update` throws `RangeError` before any retrieval or
embedding work.

### 7.2 Phase 4 — Tests + CI (complete)

All Phase 4 items are done:

- [x] Converted the 28 Deno test files to Vitest/Node (`@std/testing/bdd` and
      `@std/expect` → `vitest`, `deno.land/x/postgres` → `pg`, Deno commands →
      `node:child_process`). The empty `tests/integration/index.test.ts` was
      removed; its coverage lives in the live Redis phase-2 suites.
- [x] Added a Node-based e2e harness:
  - `tests/e2e/globalSetup.ts` starts the Postgres, Qdrant, Redis, and Redis
    REST Compose services, waits for readiness, runs
    `dbmate up --no-dump-schema`, and boots `wrangler dev --env testing` on
    port 8787. Teardown stops the Worker process group and the containers.
  - HTTP tests run through `tests/e2e/index.test.ts`; live Redis integration
    tests run in the same serial pass.
  - `tests/helpers/testDatabase.ts` wraps `pg` with the tagged-template and
    options-object API the tests previously used from the Deno Postgres driver.
- [x] Extended `vitest.config.ts` and `tsconfig.json` to `tests/unit`,
      `tests/phase1`–`tests/phase3`, `tests/e2e`, `tests/helpers`, `tests/mock`,
      and the shared `types/*.d.ts` declarations.
- [x] Converted test setup/teardown scripts from Deno to Node. The old
      `tests/scripts/*`, `tests/bootstrapTestingConfigs.ts`, and the
      `testing_server` Compose service were removed.
- [x] Updated CI to Node 22 with `npm ci`, typecheck, `npm test`,
      `npm run test:e2e`, and a Wrangler bundle dry run.
- [x] Updated deployment to `cloudflare/wrangler-action@v3` with per-environment
      migrations: staging on PR/main, production on `v*` tags or manual
      dispatch. App secrets are provisioned with `wrangler secret put`.
      Required GitHub secrets: `CLOUDFLARE_API_TOKEN`,
      `CLOUDFLARE_ACCOUNT_ID`, `STAGING_DATABASE_URL`, and
      `PRODUCTION_DATABASE_URL`; manual dispatch also reads `DATABASE_URL`
      from the selected environment.
- [x] Updated workflow path filters for `package.json`, `package-lock.json`,
      `wrangler.jsonc`, `docker/**`, and the Node/Vitest config files.

Current suites:

- `npm test` — 10 Vitest files, 30 passing tests, 11 live-Redis skips.
- `npm run test:e2e` — 3 files, 79 tests, including the Worker HTTP suite and
  the live Redis integration suites.

Exit criteria: `npm test` covers the app; CI runs on Node 22; the staging Worker
deploys per PR/main; e2e passes against `wrangler dev`.

### 7.3 Phase 5 — Staging + cutover

Work:

- [ ] Provision production infrastructure:
  - A production Hyperdrive config for the production Postgres database, with its ID in the top-level `wrangler.jsonc` block. Staging already has its own; do not point both environments at one database.
  - Dedicated Upstash Redis database and Worker secrets; keep a separate disposable test database.
  - Worker, custom domain, cron trigger.
  - Qdrant Cloud, UploadThing, Mailjet, QStash, Sentry.
- [ ] Set production vars/secrets:
  - `ENVIRONMENT=production`
  - `SERVER_URL`
  - `JWT_SECRET_KEY`
  - `GEMINI_API_KEY`, `MODEL_NAME`, `EMBEDDING_MODEL_NAME`
  - `VECTOR_DB_HOST`, `VECTOR_DB_PORT`, `VECTOR_DB_API_KEY`
  - `OBJECT_STORAGE_ACCESS_TOKEN`
  - `QSTASH_URL`, `QSTASH_TOKEN`, both signing keys
  - `MAIL_SENDER_USER`, `MAIL_SENDER_PASS`, `MAIL_SENDER_KEY`
  - `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`
  - `SENTRY_DSN`, `METRICS_SCRAPPER_TOKEN` as needed
  - Stripe values if re-enabled
  - `CLIENT_URL` (substituted into OTP mail links at send time)
- [ ] Migrate existing production data (operator-managed):
  - **Stripe customer/subscription mappings** are the durable records. Either export/import them into Redis or rebuild them from Stripe webhooks.
  - **Published-agent cache** can be rebuilt from Postgres.
  - **OTP, login-limit, inference counters, metrics** are short-lived and can usually reset.
  - If importing KV data directly, encode keys as `kv:` + JSON and values with `src/runtime/kvCodec.ts`; counters must be plain integers. Do not import raw legacy KV keys/values without the codec.
- [x] Deploy staging and run smoke/e2e. Staging Worker `mecha-agent-server-staging` has been live since 2026-12-04, with the third-party checks recorded in §6.4; production-side log/metric comparison happens after cutover.
- [ ] Deploy the production Worker and smoke-test it before cutting traffic over.
- [ ] Cut DNS/custom domain at low TTL.
- [ ] Monitor Sentry, Workers Logs, `/api/metrics`, QStash, and Redis.
- [ ] Document the rollback procedure (redeploy the previous Worker version).
- [x] Remove the Deno runtime, tooling, Docker image, and dependencies (Phase 3D).
- [ ] Decommission the old Deno Deploy deployment after production is stable (operator-managed).

Cutover is not a code-only step: the production Hyperdrive ID, Upstash credentials, domain, and secrets must exist before the Worker can serve production traffic.

---

## 8. Known issues and gotchas

1. **Hyperdrive IDs are environment-specific.** `wrangler.jsonc` uses `cec966d3680d4cbe8c664903416f6c7a` at the top level (`mecha-agent-server`), `7f7656f4a8a645188fb6fc50979535c2` under `env.staging`, and the placeholder `00000000000000000000000000000000` under `env.testing` (local-only; never deploy that environment). Confirm that the top-level config points at the intended origin, and provision a separate production Hyperdrive config and ID before deploying production. `localConnectionString` is for local dev only; a Hyperdrive config wraps one origin URL.
2. **`ENVIRONMENT` is mandatory.** The shared env schema requires it; `.dev.vars.example` sets `development`.
3. **Local Redis is not Upstash.** The Docker proxy is for development/tests; use a dedicated Upstash database for staging/production. Never expose the REST token to clients.
4. **`npm test` is not the whole test suite.** The affected Vitest suites run with `npm test`; `npm run test:e2e` boots `wrangler dev` and runs the HTTP plus live Redis suites. The live Redis tests skip unless `UPSTASH_TEST_*` is set.
5. **Use `npm ci` to restore dependencies.** Run it while Wrangler is stopped; replacing `node_modules` under a running `wrangler dev` can cause transient bundling errors.
6. **Request-scoped resources.** `PgDatabaseClient` is a single `pg.Client` per request. Do not cache it globally or reuse it across requests; Hyperdrive handles pooling.
7. **Stream completion is lifecycle-owned.** Any new LLM client must forward `onStreamCompletion`; otherwise the chat history write can race with `pgClient.end()`.
8. **Inference accounting uses the shared middleware.** Keep the status check as `< 200 || > 299`.
9. **KV counter limits.** `UpstashKvStore` counters must fit in `Number.MAX_SAFE_INTEGER`; Redis `INCRBY` is used. MGET batches are capped at 100.
10. **Prefix encoding matters.** Use `encodePrefix()`/`encodeKey()` rather than hand-building Redis keys; JSON brackets need glob escaping.
11. **The runtime is Worker-only.** There is no Deno entrypoint or `node_modules`-installed Deno toolchain. Do not reintroduce Deno-specific globals or `Deno.env` reads; use `initializeEnvVariables()` with Worker bindings.
12. **`CLIENT_URL` is substituted at send time, not build time.** The committed OTP template keeps its `{APP_URL}` placeholder; leave it in place when regenerating. An unset `CLIENT_URL` leaves the placeholder visible rather than baking a wrong origin.
13. **Sentry traces are disabled.** `src/worker.ts` sets `tracesSampleRate: 0`; only errors are reported. Adjust deliberately if tracing is needed.
14. **Workers Paid plan** is part of the locked-in stack. Validate CPU/time limits for long streams; instruction inserts and updates are now both bounded at 20 instructions per request.
15. **Do not commit local env files or credentials.** `.dev.vars` and `docker/.env.development` are gitignored for a reason.

---

## 9. Suggested next-session plan

1. Read this file, then `PHASE1.md`, `PHASE2.md`, and `PHASE3.md`; inspect `wrangler.jsonc` and `src/worker/runtime/configurations.ts`.
2. Confirm the branch/commit with `git log --oneline -3` and `git status`.
3. Install and validate:

   ```sh
   npm install
   npm run bundle-html-mails-templates
   npm run typecheck
   npm test
   npm run deploy:dry-run
   ```

4. Start local services and run the KV suite:

   ```sh
   npm run dev:services
   npm run db:migrate
   npm run test:kv:local
   ```

5. Pick the next unit of work:
   - Review and commit the Phase 3D cleanup (currently uncommitted).
   - **Phase 5**: staging is live; production provisioning, the operator-managed
     data migration, cutover, monitoring, and Deno Deploy decommission remain.
6. Update this document when a phase or checklist item changes.

---

## 10. Open decisions

- Whether bulk instruction _updates_ should share the 20-instruction insert cap.
- Whether Stripe is in scope for the initial cutover or remains disabled.
- Production hostname and DNS TTL/rollback ownership. Staging runs on `mecha-agent-server-staging.abdulrhmangoni.workers.dev`.
- Production data migration method for durable Stripe mappings and Postgres records.
