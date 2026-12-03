# Phase 0 — Workers scaffold + spike (completed)

Phase 0 established a standalone Cloudflare Workers spike alongside the Deno app.
The Deno entrypoint remains `src/server.ts`; Phase 1 now ports the shared API onto
the Worker. See [PHASE1.md](PHASE1.md) for the current migration state and setup.

## What is included

- `package.json` — Node/Wrangler/Vitest toolchain
- `wrangler.jsonc` — Worker entrypoint, `nodejs_compat`, Hyperdrive binding, local dev port
- `tsconfig.json` — typecheck config for the Worker spike
- `.dev.vars.example` / `.dev.vars` — local secrets (`.dev.vars` is gitignored)
- `src/worker.ts` — Sentry-wrapped Worker entrypoint
- `src/worker/app.ts` — Hono app with health and spike routes
- `src/worker/spikes.ts` — Postgres, Qdrant, Gemini, UploadThing, Redis, and Sentry checks
- `tests/phase0/health.test.ts` — Vitest smoke tests
- `vitest.config.ts` — Vitest config

## 1. Start the local dependencies

From the repository root:

```bash
docker compose --env-file=docker/.env.development -f docker/docker-compose-dev.yml up -d dev_database dev_vector_database
```

The Hyperdrive local connection string in `wrangler.jsonc` points at:

```text
postgres://localdev:localdev-pass@localhost:5432/mecha_agent
```

Qdrant is available at `http://localhost:6333`.

## 2. Install Node dependencies

```bash
npm install
```

## 3. Run the Worker

```bash
npm run dev
```

Wrangler serves the Worker at `http://localhost:8787`.

## 4. Hit the endpoints

Health check:

```bash
curl http://localhost:8787/health-check
```

Spike summary (shows which services are configured):

```bash
curl -H "x-spike-token: local-spike" http://localhost:8787/spike
```

Run all configured checks at once:

```bash
curl -H "x-spike-token: local-spike" http://localhost:8787/spike/all
```

Individual checks:

```bash
curl -H "x-spike-token: local-spike" http://localhost:8787/spike/postgres
curl -H "x-spike-token: local-spike" http://localhost:8787/spike/qdrant
curl -H "x-spike-token: local-spike" http://localhost:8787/spike/uploadthing
curl -H "x-spike-token: local-spike" http://localhost:8787/spike/gemini
curl -H "x-spike-token: local-spike" http://localhost:8787/spike/redis
curl -H "x-spike-token: local-spike" http://localhost:8787/spike/sentry
```

The Gemini, Redis, and Sentry checks return a clear `ok: false` message until their
credentials are added to `.dev.vars`. The Postgres, Qdrant, and UploadThing checks
should work with the values already in `.dev.vars` and the local Docker services.

## 5. Validate the toolchain

```bash
npm run typecheck
npm test
npm run deploy:dry-run
```

`npm run deploy:dry-run` bundles the Worker and reports the upload size. The
Hyperdrive `id` in `wrangler.jsonc` is a placeholder; replace it with a real
Hyperdrive configuration before deploying to Cloudflare.

## Notes

- The spike routes are disabled when `ENVIRONMENT=production`.
- The existing Deno app is untouched; `src/server.ts` is still the Deno entrypoint.
- The real API is mounted under `/api`; the isolated spike endpoints remain available
  outside production.
