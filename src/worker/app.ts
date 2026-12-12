import { Hono } from "hono";
import type { WorkerContextEnv } from "./runtime/dependencies.ts";
import bootstrapRoutes from "../routes/bootstrap.ts";
import globalErrorsHandler from "../helpers/globalErrorsHandler.ts";

export const app = new Hono<WorkerContextEnv>();

app.onError(globalErrorsHandler);

app.get("/health-check", (c) =>
  c.json({
    status: "ok",
    runtime: "cloudflare-workers",
    environment: c.env.ENVIRONMENT,
    timestamp: new Date().toISOString(),
  }),
);

/**
 * The API route tree is built once at module scope. `withWorkerDependencies`
 * (registered inside the API app) still creates a fresh lifecycle, database
 * client, services and controllers for every request.
 */
app.route("/api", bootstrapRoutes());
