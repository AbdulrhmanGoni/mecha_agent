import { Hono, type Context } from "hono";
import type { WorkerEnv } from "./env.ts";
import { buildWorkerApp } from "./runtime/app.ts";
import { WorkerRequestLifecycle } from "./runtime/lifecycle.ts";

export const app = new Hono<{ Bindings: WorkerEnv }>();

app.get("/health-check", (c) =>
  c.json({
    status: "ok",
    runtime: "cloudflare-workers",
    environment: c.env.ENVIRONMENT,
    timestamp: new Date().toISOString(),
  }),
);

const proxyToApplication = async (
  c: Context<{ Bindings: WorkerEnv }>,
) => {
  const lifecycle = new WorkerRequestLifecycle();

  try {
    const application = await buildWorkerApp(c.env, lifecycle);
    const response = await application.fetch(
      c.req.raw,
      c.env,
      c.executionCtx as unknown as ExecutionContext,
    );

    c.executionCtx.waitUntil(lifecycle.close());
    return response;
  } catch (error) {
    c.executionCtx.waitUntil(lifecycle.close());
    throw error;
  }
};

app.all("/api", proxyToApplication);
app.all("/api/*", proxyToApplication);
