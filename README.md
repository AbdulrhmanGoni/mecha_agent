# Mecha Agent (Web Server)

This is the server side of the **Mecha Agent** platform: users create their
own AI agent chatbots, give them custom instructions and knowledge as a
dataset, and publish them for the world to interact and chat with.

The server is a [Hono](https://hono.dev/) app running on
[Cloudflare Workers](https://workers.cloudflare.com/) (`src/worker.ts`), with
Postgres (via Hyperdrive/`dbmate` migrations), Qdrant for dataset embeddings,
Upstash Redis (over its REST API) for OTPs/quotas/counters, QStash for
background tasks, and UploadThing for object storage. Local development uses
Ollama for the LLM/embeddings; production uses Gemini. A daily cron trigger
enqueues scheduled background tasks.

## Documentation

Go to the
[**documentation site**](https://abdulrhmangoni.github.io/mecha_agent_docs) of
the **Mecha Agent** platform for more info.

## Contribution

I welcome any kind of contributions.

Feel free to open an issue when:

- You encounter any problems while using the **Mecha Agent** platform.
- You have an idea to enhance the **Mecha Agent** platform (e.g. new features
  or improvements).

If you want to contribute by writing code (e.g. implementing new features or
fixing bugs), don't hesitate to open a pull request. Follow the
[Getting started](#getting-started) guide below to set up the **Mecha Agent**
server on your machine and start contributing!

### Getting started

#### Prerequisites

##### [Node.js](https://nodejs.org/)

Node.js 24 or newer is required (`.nvmrc` pins `24`, and `engines` in
`package.json` enforces `>=24.0.0`). The Worker runs on the Cloudflare
`workerd` runtime through Wrangler, and all tooling runs on Node. This
project uses [pnpm](https://pnpm.io/); Node ships
[Corepack](https://nodejs.org/api/corepack.html), so run `corepack enable`
once and `pnpm` will use the pinned version from `package.json`.

##### [Docker](https://www.docker.com/)

Runs the Postgres, Qdrant, Redis, Redis REST proxy, and QStash containers.
Install it from [here](https://docs.docker.com/desktop/).

##### [Ollama](https://ollama.com/)

Runs the development LLM and embedding models on the host. Install it from
[here](https://ollama.com/download) and make sure `ollama serve` is running.
Ollama is only needed for local development (the e2e suite uses mock
LLM/embedding clients instead).

#### Setting up the development environment

First clone the repository and enter the project directory:

```sh
git clone https://github.com/AbdulrhmanGoni/mecha_agent.git
cd mecha_agent
pnpm install
```

##### Environment variables :ledger:

Create the Docker/script environment file and the Worker bindings file:

```sh
cp docker/.env.example docker/.env.development
cp .dev.vars.example .dev.vars
```

- `docker/.env.development` configures the Docker Compose services and the
  Node maintenance scripts (`db:migrate`, `db:init-vector`, `models:pull`).
- `.dev.vars` supplies the local Worker bindings (loaded automatically by
  Wrangler). Open `.dev.vars.example` for the available values. Most are
  optional in development; the Worker logs OTP mails instead of sending them
  when Mailjet is not configured.

The default local Postgres credentials are `localdev` / `localdev-pass` in
`docker/.env.example`. If you change them, also update the top-level
`localConnectionString` in `wrangler.jsonc`.

> [!NOTE]
> If you change `MODEL_NAME` or `EMBEDDING_MODEL_NAME`, make sure the models
> are available on [Ollama](https://ollama.com).

Subscriptions are currently disabled: the Worker always uses a mock payment
gateway (`src/configurations/bootstrapPaymentGatewayClient.ts`), so the
Stripe values in `.dev.vars.example` are not needed to run the server.

##### Start the local services :rocket:

Start the Docker services, apply the database schema, initialize the Qdrant
collection, and pull the Ollama models:

```sh
pnpm run dev:services
pnpm run db:migrate
pnpm run db:init-vector
pnpm run models:pull
```

`db:init-vector` sizes the Qdrant collection for the selected `ENVIRONMENT`:
768 dimensions for production (Google embeddings) and 384 otherwise (Ollama).

Then start the Worker with Wrangler:

```sh
pnpm run dev
```

`pnpm run dev` first bundles the OTP mail template (`predev` →
`pnpm run bundle-html-mails-templates`). If you edit
`html-mails-templates/oneTimePasswordMailTemplate.html`, re-run that command (edit the source template, not the generated files under)
`src/constant/html-mails-templates/`.

The Worker listens on <http://localhost:8787> (check
<http://localhost:8787/health-check> to confirm it is up). The supporting
services are available at:

```
Postgres              postgres://localhost:5432/mecha_agent
Qdrant                http://localhost:6333
Redis                 redis://localhost:6379
Redis REST proxy      http://localhost:8079
QStash                http://localhost:6666
Ollama (host)         http://localhost:11434
```

Wrangler hot-reloads the Worker when files under `src` change.

To stop the Docker services:

```sh
pnpm run dev:stop
```

Press `Ctrl+C` to stop Wrangler. `pnpm run db:rollback` rolls back the last
database migration.

#### Useful scripts

| Command                                | What it does                                                   |
| -------------------------------------- | -------------------------------------------------------------- |
| `pnpm run dev`                         | Bundle the mail template, then start the Worker on port 8787   |
| `pnpm run dev:services` / `dev:stop`   | Start/stop the development Docker services                     |
| `pnpm run dev:testing`                 | Start the Worker with the `testing` env (mock LLM/embeddings)  |
| `pnpm run db:migrate` / `db:rollback`  | Apply/roll back `dbmate` migrations against the local database |
| `pnpm run db:init-vector`              | Create the Qdrant `datasets` collection if it doesn't exist    |
| `pnpm run models:pull`                 | Pull the configured Ollama models                              |
| `pnpm run bundle-html-mails-templates` | Regenerate the bundled OTP mail template under `src/constant/` |
| `pnpm run typecheck`                   | Type-check with `tsc --noEmit`                                 |
| `pnpm test`                            | Run the fast Vitest suites (see below)                         |
| `pnpm run test:e2e`                    | Run the end-to-end suite against a local Worker                |

### Tests

Tests run on Node 24 with [Vitest](https://vitest.dev/). The fast suites live
under `tests/unit`, `tests/runtime`, `tests/kv`, and `tests/services`
(configured in `vitest.config.ts`); the end-to-end suite lives under
`tests/e2e` (`vitest.e2e.config.ts`).

Install the Node dependencies first:

```sh
pnpm install
```

Run the fast suites (no Docker required):

```sh
pnpm test
pnpm run typecheck   # also run this before opening a PR
```

`pnpm test` covers `tests/unit`, `tests/runtime`, `tests/kv`, and
`tests/services`. The live-Redis suite in `tests/kv` is skipped when
`UPSTASH_TEST_REDIS_REST_URL`/`UPSTASH_TEST_REDIS_REST_TOKEN` are unset, so it
stays fast locally. `pnpm run test:unit` runs only `tests/unit`, and
`pnpm run test:watch` starts Vitest in watch mode.

Run the end-to-end suite against a local `wrangler dev` Worker:

```sh
pnpm run test:e2e
```

The e2e command loads `docker/.env.testing`. Its global setup
(`tests/e2e/globalSetup.ts`) starts the Postgres, Qdrant, Redis, and Redis
REST containers from `docker/docker-compose-test.yml` (note: **not** QStash,
and on the test ports 10002/10003/10004/8078), applies the `dbmate`
migrations, then boots the Worker with `wrangler dev --env testing`. The
testing entrypoint (`src/worker/testing.ts`) swaps in mock LLM/embedding
clients, so Ollama and Gemini are not needed. It then runs the HTTP tests in
`tests/e2e` (auth, users, agents, API keys, datasets) plus the live Redis
integration suite from `tests/kv`, and tears the Worker and containers down
when the run finishes.

Useful switches:

- `E2E_KEEP_SERVICES=true pnpm run test:e2e` keeps the test containers running
  for debugging.
- `E2E_SKIP_SERVICES=true pnpm run test:e2e` skips container startup when the
  services are already running.

To run just the live Redis suite against already-running test services:

```sh
pnpm run test:kv:local
```

The Worker bindings used by the suite are committed in `.dev.vars.testing`
and contain local-only placeholders. Never put real credentials in that file.

## Deployment

The Worker is deployed with Wrangler. Non-secret production values live in the
top-level `vars` block of `wrangler.jsonc`; the staging values live under
`env.staging`

```sh
# Production
pnpm run deploy

# Staging
pnpm run deploy:staging

# Build the bundle without publishing
pnpm run deploy:dry-run
```

Provision Worker secrets once per environment. Production uses the top-level
Worker; staging needs `--env staging`:

```sh
pnpm exec wrangler secret put <NAME>
pnpm exec wrangler secret put <NAME> --env staging
```

In production the Worker requires every binding listed in `productionRequiredEnvVars` (`src/configurations/parseEnvironmentVariables.ts`)

Apply database migrations before deploying code that depends on them:

```sh
pnpm exec dbmate --url "$DATABASE_URL" --no-dump-schema up
```

To roll back, list the deployed versions and roll back to the previous one:

```sh
pnpm exec wrangler versions list --name mecha-agent-server
pnpm exec wrangler rollback <version-id> --name mecha-agent-server
```

### CI/CD

There is a single workflow, `.github/workflows/ci-cd.yml`. On pull requests
and on pushes to `main`, it runs `pnpm run typecheck`, `pnpm test`, `pnpm run test:e2e`, and a Worker
bundle dry run.

If those jobs pass on a push to `main`, the
`production` GitHub environment job applies the database migrations
(`PRODUCTION_DATABASE_URL` GitHub repo secret) and deploys the Worker with
`wrangler deploy --env=""`. There is no staging deploy and no tag-triggered
deploy in CI; staging is deployed manually with `pnpm run deploy:staging`.
