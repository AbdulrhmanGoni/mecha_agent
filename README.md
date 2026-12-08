# Mecha Agent (Web Server)

This is the server side of **Mecha Agent** platform where users create their own
AI agent chatbots, Give them custom instructions and knowledge as dataset, And
publish them for the world to interact and chat with.

## Documentation

Go to the
[**documentation site**](https://abdulrhmangoni.github.io/mecha_agent_docs) of
**Mecha Agent** platform for more info

## Contribution

I welcome any kind of contributions.

Fell free to open an issue when:

- You encounter any problems in while using **Mecha Agent** platform.
- You have an idea to enhance **Mecha Agent** platform (e.g New features or
  improvements).

If you want to contribute by writing code (e.g Impelementing new features or
fixing bugs), Don't hesitate to open a pull request, Follow the following
[Get started](#get-started) guide to set up the **Mecha Agent** server side in
your machine and start your contributions!

### Get Started

#### Prerequisites

##### [Node.js](https://nodejs.org/)

Node.js 22.12 or newer is required. The Worker runs on the Cloudflare `workerd`
runtime through Wrangler, and all tooling runs on Node.

##### [Docker](https://www.docker.com/)

The platform for running the Postgres, Qdrant, Redis, QStash, and observability
containers. Install it from [here](https://docs.docker.com/desktop/).

##### [Ollama](https://ollama.com/)

Runs the development LLM and embedding models on the host. Install it from
[here](https://ollama.com/download) and make sure `ollama serve` is running.

#### Setting up the development environment

First clone the repository and enter the project directory:

```sh
git clone https://github.com/AbdulrhmanGoni/mecha_agent.git
cd mecha_agent
npm install
```

##### Environment variables :ledger:

Create the Docker/script environment file and the Worker bindings file:

```sh
cp docker/.env.example docker/.env.development
cp .dev.vars.example .dev.vars
```

- `docker/.env.development` configures the Docker Compose services and the
  Node maintenance scripts.
- `.dev.vars` supplies the local Worker bindings. Open `.dev.vars.example` for
  the available values. Most are optional in development; the Worker logs OTP
  mails instead of sending them when Mailjet is not configured.

The default local Postgres credentials are `localdev` / `localdev-pass` in
`docker/.env.example`. If you change them, also update the top-level
`localConnectionString` in `wrangler.jsonc`.

> [!NOTE]
> If you change `MODEL_NAME` or `EMBEDDING_MODEL_NAME`, make sure the models are
> available on [Ollama](https://ollama.com).

##### Start the local services :rocket:

Start the Docker services, apply the database schema, initialize the Qdrant
collection, and pull the Ollama models:

```sh
npm run dev:services
npm run db:migrate
npm run db:init-vector
npm run models:pull
```

`db:init-vector` sizes the Qdrant collection for the selected `ENVIRONMENT`:
768 dimensions for production (Google embeddings) and 384 otherwise (Ollama).

Then start the Worker with Wrangler:

```sh
npm run dev
```

The Worker listens on <http://localhost:8787>. The supporting services are
available at:

```
Postgres              http://localhost:5432
Qdrant                http://localhost:6333
Redis                 http://localhost:6379
Redis REST proxy      http://localhost:8079
QStash                http://localhost:6666
Ollama (host)         http://localhost:11434
Prometheus            http://localhost:9090
Grafana               http://localhost:4444
```

Wrangler hot-reloads the Worker when files under `src` change. Prometheus and
the Stripe CLI run in Docker and reach the host Worker through
`host.docker.internal`.

To stop the Docker services:

```sh
npm run dev:stop
```

Press `Ctrl+C` to stop Wrangler.

#### Tests :test_tube:

Tests run on Node 22 with [Vitest](https://vitest.dev/). The suites live under
`tests/unit`, `tests/runtime`, `tests/kv`, `tests/services`, and `tests/e2e`.

Install the Node dependencies first:

```sh
npm install
```

Run the fast unit and service suites (no Docker required):

```sh
npm test
```

Run the end-to-end suite against a local `wrangler dev` Worker:

```sh
npm run test:e2e
```

The e2e command loads `docker/.env.testing`, starts the Postgres, Qdrant, Redis,
and Redis REST containers from `docker/docker-compose-test.yml`, applies the
`dbmate` migrations, boots the Worker with `wrangler dev --env testing`, and then
runs the HTTP tests plus the live Redis integration suites. It tears the Worker
and containers down when the run finishes.

Useful switches:

- `E2E_KEEP_SERVICES=true npm run test:e2e` keeps the test containers running
  for debugging.
- `E2E_SKIP_SERVICES=true npm run test:e2e` skips container startup when the
  services are already running.

The Worker bindings used by the suite are committed in `.dev.vars.testing` and
contain local-only placeholders. Never put real credentials in that file.

`npm test` intentionally stays fast: the live Redis tests are skipped there and
only run as part of `npm run test:e2e`.

## Deployment

The Worker is deployed with Wrangler. Non-secret production values live in the
top-level `vars` block of `wrangler.jsonc`; the staging values live under
`env.staging`.

```sh
# Production
npm run deploy

# Staging
npm run deploy:staging

# Build the bundle without publishing
npm run deploy:dry-run
```

Provision Worker secrets once per environment. Production uses the top-level
Worker; staging needs `--env staging`:

```sh
npx wrangler secret put <NAME>
npx wrangler secret put <NAME> --env staging
```

Apply database migrations before deploying code that depends on them:

```sh
npx dbmate --url "$DATABASE_URL" --no-dump-schema up
```

To roll back, list the deployed versions and roll back to the previous one:

```sh
npx wrangler versions list --name mecha-agent-server
npx wrangler rollback <version-id> --name mecha-agent-server
```

CI deploys staging on pushes to `main` and production on `v*` tags. The
workflows are in `.github/workflows/ci-cd.yml` and `.github/workflows/deploy.yml`.
