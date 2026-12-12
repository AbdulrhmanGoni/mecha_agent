import type { Context, ErrorHandler } from "hono";
import { routePath } from "hono/route";
import { HTTPException } from "hono/http-exception";
import { captureException } from "../observability/errorReporter.ts";
import type { WorkerContextEnv } from "../worker/runtime/dependencies.ts";

/**
 * Collects field names only. Request values (passwords, OTPs, tokens) must
 * never be forwarded to the error reporter.
 */
export function collectFieldNames(value: unknown, prefix = ""): string[] {
    if (value === null || typeof value !== "object") {
        return [];
    }

    return Object.entries(value).flatMap(([field, nested]) => {
        const name = prefix ? `${prefix}.${field}` : field;

        return nested !== null && typeof nested === "object" && !Array.isArray(nested)
            ? [name, ...collectFieldNames(nested, name)]
            : [name];
    });
}

/**
 * Errors can surface from any route, so the handler must read every
 * validation target; the context is kept fully generic for that.
 */
type ErrorsHandlerContext = Context<WorkerContextEnv, any, any>;

/**
 * One error handler for the whole Worker: API route errors and request
 * bootstrap failures (env validation, missing bindings) both go through it.
 */
export const globalErrorsHandler: ErrorHandler<WorkerContextEnv> = async (err, context) => {
    const c: ErrorsHandlerContext = context;

    if (c.env.ENVIRONMENT !== "production") {
        console.log(err)
    }

    void Promise.resolve().then(() => captureException(err, {
        user: { email: c.var.userEmail },
        extra: {
            route: `${c.req.method} ${routePath(c)}`,
            path: c.req.path,
            payloadFields: {
                json: collectFieldNames(c.req.valid("json")),
                form: collectFieldNames(c.req.valid("form")),
                query: collectFieldNames(c.req.valid("query")),
            }
        }
    }))

    if (err instanceof HTTPException) {
        if (err.message) {
            return c.json({ error: err.message }, err.status);
        } else {
            return c.json(await err.getResponse().json(), err.status);
        }
    } else {
        return c.json({ error: "Unexpected Server Error !" }, 500)
    }
}

export default globalErrorsHandler;
