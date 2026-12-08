# Phase 3 — Async correctness + third-party cleanup

Phase 3 hardens request paths that can exceed Worker CPU/time limits and removes
Deno-only tooling from the mail-template build. All items are complete: the batch
cap and Node mail templating are implemented, Qdrant Cloud, Gemini streaming,
Mailjet, QStash, UploadThing, and Sentry were verified on the staging Worker, and
the Deno-only packages and runtime code were removed in the Phase 3D cleanup.

## Instruction batch cap

- `src/constant/instructions.ts` defines `maxInstructionsPerBatch = 20` and the
  shared user-facing error message, parameterized by the operation (`insert` or
  `update`).
- `src/validation/instructions/insertInstructionsInputValidator.ts` and
  `src/validation/instructions/updateInstructionsInputValidator.ts` reject an
  array longer than the limit with `413` and
  `{ error: instructionBatchSizeErrorMessage(n, operation) }` before Zod runs.
  Empty arrays and malformed bodies keep their existing `400` responses.
- `src/services/VectorDatabaseService.insert()` and
  `VectorDatabaseService.update()` throw `RangeError` before any retrieval or
  `embedText()` call. The HTTP guards make this unreachable through the API, but
  they protect non-HTTP callers (for example a future QStash offload).
- 20 is a deliberate limit: each instruction is embedded sequentially and
  upserted to Qdrant before the request returns. Offloading remains possible
  later, but it changes the HTTP contract (immediate ack + async failures).

## Mail template generator + runtime `CLIENT_URL`

- `scripts/bundleHtmlMailsTemplates.ts` is Node-only: it uses `juice`,
  `@minify-html/node`, `node:fs/promises`, and the global `Buffer` base64 API.
  Run it with:

  ```sh
  npm run bundle-html-mails-templates
  ```

  The `deno.json` tasks (removed in Phase 3D) delegated to the npm script so
  existing commands kept working during the transition.
- The generator writes the committed
  `src/constant/html-mails-templates/oneTimePasswordMailTemplate.min.ts` plus the
  gitignored `.min.txt` artifact. The committed module is byte-identical to the
  previous Deno pipeline output apart from the `{APP_URL}` placeholder.
- `{APP_URL}` is no longer replaced at build time. `createOneTimePasswordMail()`
  substitutes it from `CLIENT_URL` at send time, trimming a trailing slash.
  When `CLIENT_URL` is unset the placeholder stays visible rather than emitting a
  misleading relative link.
- `CLIENT_URL` was added to the shared env schema, `WorkerEnv`, the production
  required-binding list, and `.dev.vars.example`. Production deploys must set it.
- `.github/workflows/deploy.yml` installs Node 22, runs `npm ci`, then runs
  `npm run bundle-html-mails-templates`. The workflow no longer prepares a
  temporary `.env`.

## Tests

`tests/phase3/` is wired into `vitest.config.ts` and `tsconfig.json`.

- `instructionsBatchSize.test.ts` — 20 accepted (`201` insert, `200` update),
  21 rejected with the exact operation-specific message, empty/malformed bodies
  still `400`, and `VectorDatabaseService` rejects oversized insert/update
  batches before retrieving, embedding, or upserting.
- `mailTemplates.test.ts` — committed `.min.ts` matches a fresh bundle, no
  environment-specific URL is baked in, the logo stays inlined, `CLIENT_URL` and
  OTP substitution work, trailing slashes are normalized, and an unset
  `CLIENT_URL` leaves the placeholder.

## Staging verification (2026-12-04)

Verified by the operator against the deployed Worker
`mecha-agent-server-staging` (`https://mecha-agent-server-staging.abdulrhmangoni.workers.dev`)
after setting the staging secrets and migrating the staging database:

- Qdrant Cloud over TLS (host, port, API key).
- Gemini streaming through the chat route.
- Mailjet HTTP delivery of the OTP mail, with `CLIENT_URL` substituted.
- QStash publishing and signature verification on `POST /api/background-tasks`.
- UploadThing deletes.
- Sentry error reporting.

The pass also fixed the sign-up guard in `AuthController`: it checked the
`authResponsesMessages.notVerifiedEmail` constant instead of the service result,
so an existing unverified account always took that branch. It now checks
`result.notVerifiedEmail`. Stripe was not exercised because it is disabled.

## Validation

Current results (2026-12-04; Deno commands were removed in the Phase 3D cleanup):

| Command | Result |
| --- | --- |
| `npm run typecheck` | Passed |
| `npm test` | 29 passed, 11 skipped (9 files) |
| `npm run test:kv:local` | 24 passed (4 files) |
| `deno check src/server.ts` | Passed (historical) |
| `deno task test:unit` | 4 steps passed (historical) |
| `npm run deploy:dry-run` | 3,231.52 KiB / 588.40 KiB gzip |
| `git diff --check` | Passed |
| Both Compose config checks | Passed |

The clean `npm ci` baseline at `1aa46f2` is 3,230.50 KiB / 588.06 KiB gzip, so
the Phase 3 code adds roughly 1 KiB.

Staging (same day), against `mecha-agent-server-staging`:

| Check | Result |
| --- | --- |
| Qdrant Cloud (TLS) | Passed |
| Gemini streaming | Passed |
| Mailjet HTTP (OTP) | Passed |
| QStash publish + signatures | Passed |
| UploadThing deletes | Passed |
| Sentry | Passed |

## Deferred

- [x] **D. Remove Deno-only packages and code.** Completed in Phase 3D: the Deno
  entrypoints/adapters, `deno.json`, `deno.lock`, the Deno Docker image, and the
  Deno-only packages were removed. See [`MIGRATION.md`](MIGRATION.md) §3.6.
- [x] **Instruction *update* route cap.** `updateInstructionsInputValidator`
  rejects more than 20 entries with `413`, and `VectorDatabaseService.update`
  throws `RangeError` before any retrieval or embedding work.
