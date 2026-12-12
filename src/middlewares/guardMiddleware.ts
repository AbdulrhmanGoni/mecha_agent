import type { MiddlewareHandler } from "hono";
import type { GuardRouteOptions } from "../services/GuardService.ts";
import type { WorkerContextEnv } from "../worker/runtime/dependencies.ts";

/**
 * Route-tree-level guard middleware. It resolves the request-scoped
 * GuardService from the Hono context, so the route tree can be built once at
 * module scope while auth dependencies stay isolated per request.
 */
export function guardRoute(
    options: GuardRouteOptions,
): MiddlewareHandler<WorkerContextEnv> {
    return (c, next) =>
        c.var.dependencies.services.guardService.guardRoute(options)(c, next);
}

export const publicAgentCheck: MiddlewareHandler<WorkerContextEnv> = (
    c,
    next,
) => c.var.dependencies.services.guardService.publicAgentCheck(c, next);
