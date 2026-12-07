# Phase 2 — Redis KV

Phase 2 moves the Worker's KV dependency from Deno KV to Upstash Redis. The
legacy Deno runtime kept using `DenoKvStore` until it was removed in the Phase 3D
cleanup; the Worker uses `UpstashKvStore` through the shared `KVStore`/`KVAtomic`
contracts in `src/runtime/contracts.ts`.

## Implementation

- `src/runtime/upstashKv.ts` implements `KVStore` and `KVAtomic` on top of
  `@upstash/redis`.
- `src/runtime/kvCodec.ts` maps structured Deno-style keys to Redis strings and
  JSON-encodes values. Bigint counters are stored as plain integers so they stay
  compatible with `INCRBY`.
- `get`, `getMany`, `set` (millisecond TTL), `delete`, prefix `SCAN`+`MGET`
  listing, and `MULTI`-backed atomic `sum`/`set`/`delete` are implemented.
- `getMany` and scan-page reads batch `MGET` in groups of 100 keys so large key
  sets stay within Upstash REST request limits.
- Service call sites were migrated in the Phase 1 port: OTP verification, login
  attempt limits, inference quotas, traffic metrics, Stripe customer and
  subscription mappings, the published-agent cache, weekly inference rollover,
  and `delete_user_legacy`.
- `kv.enqueue` was replaced with the existing QStash client; scheduled handlers
  publish the daily background tasks.

## Local Redis

Both Docker Compose files run Redis plus `hiett/serverless-redis-http`, a local
Upstash-compatible REST proxy:

| Runtime | Redis | REST proxy | Proxy token |
| --- | --- | --- | --- |
| Development (`docker-compose-dev.yml`) | `localhost:6379` | `http://127.0.0.1:8079` | `local-redis-token` |
| Testing (`docker-compose-test.yml`) | `localhost:10004` | `http://127.0.0.1:8078` | `testing-redis-token` |

Start them with the database:

```sh
docker compose --env-file=docker/.env.development -f docker/docker-compose-dev.yml up -d dev_database dev_redis dev_redis_rest
docker compose --env-file=docker/.env.testing -f docker/docker-compose-test.yml up -d testing_redis testing_redis_rest
```

`docker/.env.example` and `.dev.vars.example` contain the development values.
The test values live in `docker/.env.testing`. These tokens are local-only
placeholders and must never be reused for staging or production.

## Tests

Unit coverage runs with the normal suite:

```sh
npm test
```

The integration suites run against a real Redis REST endpoint. Point
`UPSTASH_TEST_REDIS_REST_URL` and `UPSTASH_TEST_REDIS_REST_TOKEN` at a disposable
database, then run:

```sh
npm run test:redis        # adapter contract: codec, TTL, atomic ops, prefix scan
```

With the local Docker services running, the `:local` variants load
`docker/.env.testing` automatically:

```sh
npm run test:redis:local  # adapter contract against localhost:8078
npm run test:kv:local     # adapter + KV-backed service flows
```

`tests/phase2/kvFlows.integration.test.ts` covers:

- OTP storage, TTL, failed verification, and atomic consume/mark-verified.
- Failed-login counters, lockout at the configured maximum, and cleanup on
  successful login.
- Inference quota enforcement, skipped inferences, and non-2xx responses.
- Metrics counters, latency buckets, prefix listing, and Prometheus rendering.
- Stripe customer/subscription mappings.
- Published-agent cache writes, deletes, and transaction rollback.
- Weekly inference rollover and `delete_user_legacy` cleanup.

Every integration test uses unique e-mail addresses/agent IDs and removes the
keys it created. The adapter test uses a throwaway key prefix.

## Production

Use a dedicated Upstash database for the Worker and a separate disposable
database for integration tests. Store the REST URL and token as Worker secrets;
do not commit them or expose them to the client. `src/worker/runtime/configurations.ts`
fails fast in production when either binding is missing.

The legacy Deno KV adapter (`src/runtime/denoKv.ts`) was removed in the Phase 3D
cleanup, so the Worker is the only runtime.

## Remaining work

Phase 2 does not provision production infrastructure. Before cutover:

- Create the production Hyperdrive configuration and replace the placeholder ID
  in `wrangler.jsonc`.
- Create the production Upstash database and set the Worker secrets.
- Validate production mail (Mailjet HTTP), Qdrant, Stripe, and QStash
  connectivity from the deployed Worker.
- Wire deployment/migrations into CI and run a staged traffic cutover.
- Decommission the Deno entrypoint and Docker server image after the cutover
  window. (The code and image were removed in the Phase 3D cleanup.)

The next plan phase (async correctness and third-party cleanup) still needs:

- A maximum batch size for instruction inserts, or offloading the embedding and
  Qdrant upsert to a QStash job.
- A Node-based mail-template generator and runtime `CLIENT_URL` substitution.
- Removal of the Deno-only packages from the dependency graph once the Deno
  runtime is retired. (Completed in Phase 3D.)
- Live verification of Qdrant Cloud, UploadThing deletes, Gemini streaming, and
  Stripe if it is re-enabled.

Cron-triggered background-task publishing and draining streamed chat completions
before closing the request database are already implemented.
