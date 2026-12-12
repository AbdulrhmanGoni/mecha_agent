import type { MiddlewareHandler } from "hono";
import type { WorkerContextEnv } from "../worker/runtime/dependencies.ts";

/**
 * Resolves the request-scoped inference tracker from the Hono context so the
 * route tree can be built once at module scope.
 */
export const trackInferences: MiddlewareHandler<WorkerContextEnv> = (
    c,
    next,
) => c.var.dependencies.middlewares.inferencesMiddleware.trackInferences(c, next);
