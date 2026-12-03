import "./worker/sentry.ts";
import * as Sentry from "@sentry/cloudflare";
import { app } from "./worker/app.ts";
import type { WorkerEnv } from "./worker/env.ts";
import { runScheduledTasks } from "./worker/scheduled.ts";

export default Sentry.withSentry(
  (env: WorkerEnv) => ({
    dsn: env.SENTRY_DSN || undefined,
    enabled: Boolean(env.SENTRY_DSN),
    tracesSampleRate: 0,
  }),
  {
    fetch: app.fetch,
    async scheduled(_controller, env, ctx) {
      ctx.waitUntil(runScheduledTasks(env));
    },
  },
);
