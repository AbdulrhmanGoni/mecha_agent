import z from "zod";

/**
 * Environment variables that must be set when ENVIRONMENT is "production". 
 * Development and testing may omit these and keep their optional local behavior.
 */
export const productionRequiredEnvVars = [
    "JWT_SECRET_KEY",
    "GEMINI_API_KEY",
    "MODEL_NAME",
    "EMBEDDING_MODEL_NAME",
    "SERVER_URL",
    "CLIENT_URL",
    "QSTASH_URL",
    "QSTASH_TOKEN",
    "QSTASH_CURRENT_SIGNING_KEY",
    "QSTASH_NEXT_SIGNING_KEY",
    "UPSTASH_REDIS_REST_URL",
    "UPSTASH_REDIS_REST_TOKEN",
    "VECTOR_DB_HOST",
    "VECTOR_DB_API_KEY",
    "OBJECT_STORAGE_ACCESS_TOKEN",
    "MAIL_SENDER_USER",
    "MAIL_SENDER_PASS",
    "MAIL_SENDER_KEY",
] as const;

export const envSchema = z.object({
    ENVIRONMENT: z.enum(["testing", "production", "development"]),

    GEMINI_API_KEY: z.string().optional(),

    VECTOR_DB_PORT: z.coerce.number().optional(),
    VECTOR_DB_HOST: z.string(),
    VECTOR_DB_API_KEY: z.string().optional(),

    OBJECT_STORAGE_ACCESS_TOKEN: z.string().optional(),

    UPSTASH_REDIS_REST_URL: z.string().optional(),
    UPSTASH_REDIS_REST_TOKEN: z.string().optional(),

    OLLAMA_HOST: z.string().optional(),

    MODEL_NAME: z.string().default("qwen2.5:3b-instruct"),
    EMBEDDING_MODEL_NAME: z.string().default("all-minilm:l6-v2"),

    JWT_SECRET_KEY: z.string(),

    CLIENT_URL: z.string().optional(),

    STRIPE_SECRET_KEY: z.string().optional(),
    STRIPE_WEBHOOK_SECRET: z.string().optional(),
    PRO_SUBSCRIPTION_PRICE_ID: z.string().optional(),
    SUCCESSFUL_SUBSCRIPTION_REDIRECT_URL: z.string().optional(),
    CANCEL_SUBSCRIPTION_REDIRECT_URL: z.string().optional(),

    MAIL_SENDER_USER: z.string().optional(),
    MAIL_SENDER_PASS: z.string().optional(),
    MAIL_SENDER_KEY: z.string().optional(),

    QSTASH_URL: z.string().default(""),
    QSTASH_TOKEN: z.string().default(""),
    SERVER_URL: z.string().default(""),
    QSTASH_NEXT_SIGNING_KEY: z.string().default(""),
    QSTASH_CURRENT_SIGNING_KEY: z.string().default(""),
}).superRefine((values, ctx) => {
    if (values.ENVIRONMENT !== "production") {
        return;
    }

    for (const key of productionRequiredEnvVars) {
        if (!values[key]) {
            ctx.addIssue({
                code: "custom",
                path: [key],
                message: `${key} is required in production`,
            });
        }
    }
});

export type EnvironmentVariables = z.infer<typeof envSchema>;

let source: Record<string, string | undefined> | undefined;
let cached: EnvironmentVariables | undefined;

function parseEnvironmentVariables(
    values: Record<string, string | undefined>,
): EnvironmentVariables {
    const vars: Record<string, string | undefined> = {};

    for (const key in envSchema.shape) {
        const value = values[key];
        // Treat an empty value the same as an unset variable so optional
        // fields fall back to their defaults instead of becoming "" or 0.
        vars[key] = value === "" ? undefined : value;
    }

    if (vars.ENVIRONMENT === "production") {
        const missingBindings = productionRequiredEnvVars.filter(
            (key) => !vars[key],
        );

        if (missingBindings.length > 0) {
            throw new Error(
                `Missing required production bindings: ${missingBindings.join(", ")}`,
            );
        }
    }

    return envSchema.parse(vars);
}

/**
 * Seeds the environment snapshot for the current isolate.
 *
 * The Worker calls this for every request with its bindings and the Node test
 * harness calls it with the local test values. Repeated identical bindings are
 * ignored, so the schema is parsed once per isolate instead of once per
 * request. Tests that need a different snapshot can call this again with new
 * values.
 */
export function initializeEnvVariables(
    values: Record<string, string | undefined>,
): void {
    if (source && haveSameValues(source, values)) {
        return;
    }

    source = values;
    cached = undefined;
}

function haveSameValues(
    current: Record<string, string | undefined>,
    next: Record<string, string | undefined>,
): boolean {
    const currentKeys = Object.keys(current);

    if (currentKeys.length !== Object.keys(next).length) {
        return false;
    }

    return currentKeys.every((key) => current[key] === next[key]);
}

export function getEnvVariables(): EnvironmentVariables {
    if (!source) {
        throw new Error(
            "Environment variables are not initialized. Call initializeEnvVariables() before using parsedEnvVariables.",
        );
    }

    cached ??= parseEnvironmentVariables(source);

    return cached;
}

export function resetEnvVariablesForTests(): void {
    source = undefined;
    cached = undefined;
}

/**
 * A lazy proxy keeps module-level imports side-effect free. Runtime-specific
 * entrypoints initialize the source before any value is read.
 */
export const parsedEnvVariables = new Proxy({} as EnvironmentVariables, {
    get(_target, property) {
        return getEnvVariables()[property as keyof EnvironmentVariables];
    },
});

export default parsedEnvVariables;
