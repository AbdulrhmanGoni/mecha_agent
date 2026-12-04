# Phase 3 — Async correctness + third-party cleanup

Phase 3 hardens request paths that can exceed Worker CPU/time limits and removes
Deno-only tooling from the mail-template build. Two of the four items are
implemented; live third-party verification and Deno-only package removal remain.

## Instruction batch cap

- `src/constant/instructions.ts` defines `maxInstructionsPerInsert = 20` and the
  single user-facing error message.
- `src/validation/instructions/insertInstructionsInputValidator.ts` rejects an
  array longer than the limit with `413` and
  `{ error: instructionBatchSizeErrorMessage(n) }` before Zod runs. Empty arrays
  and malformed bodies keep their existing `400` responses.
- `src/services/VectorDatabaseService.insert()` throws `RangeError` before any
  `embedText()` call. The HTTP guard makes this unreachable through the API, but
  it protects non-HTTP callers (for example a future QStash offload).
- 20 is a deliberate limit: each instruction is embedded sequentially and
  upserted to Qdrant before the request returns. Offloading remains possible
  later, but it changes the HTTP contract (immediate ack + async failures).
- The instruction *update* route (`updateInstructionsInputValidator`) is still
  uncapped and re-embeds every instruction; cap it the same way before accepting
  larger update batches.

## Mail template generator + runtime `CLIENT_URL`

- `scripts/bundleHtmlMailsTemplates.ts` is Node-only: it uses `juice`,
  `@minify-html/node`, `node:fs/promises`, and the global `Buffer` base64 API.
  Run it with:

  ```sh
  npm run bundle-html-mails-templates
  ```

  `deno.json`'s `bundle-html-mails-templates:dev`/`:prod` tasks delegate to the
  npm script so existing commands keep working.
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

- `instructionsBatchSize.test.ts` — 20 accepted (`201`), 21 rejected with the
  exact message, empty/malformed bodies still `400`, and `VectorDatabaseService`
  rejects an oversized batch without embedding or upserting.
- `mailTemplates.test.ts` — committed `.min.ts` matches a fresh bundle, no
  environment-specific URL is baked in, the logo stays inlined, `CLIENT_URL` and
  OTP substitution work, trailing slashes are normalized, and an unset
  `CLIENT_URL` leaves the placeholder.

## Validation

Current results (2026-12-04):

| Command | Result |
| --- | --- |
| `npm run typecheck` | Passed |
| `npm test` | 29 passed, 11 skipped (9 files) |
| `npm run test:kv:local` | 24 passed (4 files) |
| `deno check src/server.ts` | Passed |
| `deno task test:unit` | 4 steps passed |
| `npm run deploy:dry-run` | 3,231.52 KiB / 588.40 KiB gzip |
| `git diff --check` | Passed |
| Both Compose config checks | Passed |

The clean `npm ci` baseline at `001a70b` is 3,230.50 KiB / 588.06 KiB gzip, so
the Phase 3 code adds roughly 1 KiB.

## Remaining

- **C. Live third-party verification.** Still needs a deployed Worker and real
  credentials: Qdrant Cloud, UploadThing deletes, Gemini streaming, Mailjet
  HTTP, QStash signatures/retries, and Stripe if re-enabled.
- **D. Remove Deno-only packages.** Deferred until after cutover; the Deno
  runtime still uses `nodemailer`, `node-mailjet`, `@sentry/deno`,
  `@denokv-gui-client/bridge-server`, and deno.land/x/postgres.
