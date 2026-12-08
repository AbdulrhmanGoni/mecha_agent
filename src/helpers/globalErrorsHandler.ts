import { BlankEnv, HTTPResponseError } from "hono/types";
import { Context } from "hono";
import { routePath } from "hono/route";
import { HTTPException } from "hono/http-exception";
import parsedEnvVariables from "../configurations/parseEnvironmentVariables.ts";
import { captureException } from "../observability/errorReporter.ts";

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

export default async (err: Error | HTTPResponseError, c: Context<BlankEnv, never, never>) => {
    if (parsedEnvVariables.ENVIRONMENT !== "production") {
        console.log(err)
    }

    void Promise.resolve().then(() => captureException(err, {
        user: { email: (c.var as Record<string, string> | undefined)?.userEmail },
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
