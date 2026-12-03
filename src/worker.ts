import * as Sentry from "@sentry/cloudflare";
import { app } from "./worker/app.ts";
import type { WorkerEnv } from "./worker/env.ts";

export default Sentry.withSentry(
  (env: WorkerEnv) => ({
    dsn: env.SENTRY_DSN || undefined,
    enabled: Boolean(env.SENTRY_DSN),
    tracesSampleRate: 0,
  }),
  {
    fetch: app.fetch,
  },
);
