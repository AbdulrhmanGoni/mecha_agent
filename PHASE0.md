# Phase 0 — Workers scaffold (completed)

Phase 0 established the standalone Cloudflare Workers toolchain alongside the
Deno app and verified the external services with temporary `/spike/*` routes.

The spike routes were removed after Phase 1, when the real API and its runtime
adapters became available on the Worker. See [PHASE1.md](PHASE1.md) for the
current setup and [PHASE2.md](PHASE2.md) for the Redis KV work.

The Deno entrypoint remains `src/server.ts`; the Worker entrypoint is
`src/worker.ts`.
