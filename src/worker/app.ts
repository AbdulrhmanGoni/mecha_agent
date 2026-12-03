import { Hono, type Context } from "hono";
import type { WorkerEnv } from "./env.ts";
import { getWorkerApp } from "./runtime/app.ts";
import {
  runGeminiSpike,
  runPostgresSpike,
  runQdrantSpike,
  runRedisSpike,
  runSentrySpike,
  runUploadThingSpike,
} from "./spikes.ts";

export const app = new Hono<{ Bindings: WorkerEnv }>();

app.use("/spike/*", async (c, next) => {
  if (c.env.ENVIRONMENT === "production") {
    return c.json({ error: "Phase 0 spike endpoints are disabled in production" }, 404);
  }

  const expectedToken = c.env.PHASE0_SPIKE_TOKEN;

  if (expectedToken && c.req.header("x-spike-token") !== expectedToken) {
    return c.json({ error: "Missing or invalid x-spike-token header" }, 401);
  }

  await next();
});

app.get("/health-check", (c) =>
  c.json({
    status: "ok",
    runtime: "cloudflare-workers",
    environment: c.env.ENVIRONMENT ?? "unknown",
    timestamp: new Date().toISOString(),
  }),
);

const proxyToApplication = async (
  c: Context<{ Bindings: WorkerEnv }>,
) => {
  const application = await getWorkerApp(c.env);
  let executionCtx: ExecutionContext | undefined;

  try {
    executionCtx = c.executionCtx as unknown as ExecutionContext;
  } catch {
    executionCtx = undefined;
  }

  return application.fetch(c.req.raw, c.env, executionCtx);
};

app.all("/api", proxyToApplication);
app.all("/api/*", proxyToApplication);

app.get("/spike", (c) =>
  c.json({
    message: "Phase 0 spike endpoints",
    configured: {
      hyperdrive: Boolean(c.env.HYPERDRIVE?.connectionString),
      redis: Boolean(c.env.UPSTASH_REDIS_REST_URL && c.env.UPSTASH_REDIS_REST_TOKEN),
      qdrant: Boolean(c.env.VECTOR_DB_HOST),
      gemini: Boolean(c.env.GEMINI_API_KEY),
      uploadthing: Boolean(c.env.OBJECT_STORAGE_ACCESS_TOKEN),
      sentry: Boolean(c.env.SENTRY_DSN),
    },
    endpoints: {
      all: "/spike/all",
      postgres: "/spike/postgres",
      qdrant: "/spike/qdrant",
      gemini: "/spike/gemini",
      uploadthing: "/spike/uploadthing",
      redis: "/spike/redis",
      sentry: "/spike/sentry",
    },
  }),
);

app.get("/spike/postgres", async (c) => c.json(await runPostgresSpike(c.env)));

app.get("/spike/qdrant", async (c) => c.json(await runQdrantSpike(c.env)));

app.get("/spike/gemini", async (c) => c.json(await runGeminiSpike(c.env)));

app.get("/spike/uploadthing", async (c) => c.json(await runUploadThingSpike(c.env)));

app.get("/spike/redis", async (c) => c.json(await runRedisSpike(c.env)));

app.get("/spike/sentry", async (c) => c.json(await runSentrySpike(c.env)));

app.get("/spike/all", async (c) => {
  const [postgres, qdrant, gemini, uploadthing, redis, sentry] = await Promise.all([
    runPostgresSpike(c.env),
    runQdrantSpike(c.env),
    runGeminiSpike(c.env),
    runUploadThingSpike(c.env),
    runRedisSpike(c.env),
    runSentrySpike(c.env),
  ]);

  return c.json({ postgres, qdrant, gemini, uploadthing, redis, sentry });
});
