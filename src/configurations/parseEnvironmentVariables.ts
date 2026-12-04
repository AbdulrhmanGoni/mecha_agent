import z from "zod";
import { parseEnvironmentVariables } from "../helpers/parseEnvironmentVariables.ts";

export const envSchema = z.object({
    ENVIRONMENT: z.enum(["testing", "production", "development"]),

    GEMINI_API_KEY: z.string().optional(),

    SERVER_PORT: z.coerce.number().default(10000),

    DB_PORT: z.coerce.number().optional(),
    DB_HOST: z.string(),
    DB_NAME: z.string(),
    DB_USERNAME: z.string(),
    DB_PASSWORD: z.string(),
    DB_REQUIRE_SSL_MODE: z.string().optional(),

    VECTOR_DB_PORT: z.coerce.number().optional(),
    VECTOR_DB_HOST: z.string(),
    VECTOR_DB_API_KEY: z.string().optional(),

    OBJECT_STORAGE_ACCESS_TOKEN: z.string().optional(),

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

    SENTRY_DSN: z.string().optional(),

    MAIL_SENDER_HOST: z.string().optional(),
    MAIL_SENDER_PORT: z.string().optional(),
    MAIL_SENDER_USER: z.string().optional(),
    MAIL_SENDER_PASS: z.string().optional(),
    MAIL_SENDER_KEY: z.string().optional(),

    METRICS_SCRAPPER_TOKEN: z.string().optional(),

    QSTASH_URL: z.string().default(""),
    QSTASH_TOKEN: z.string().default(""),
    SERVER_URL: z.string().default(""),
    QSTASH_NEXT_SIGNING_KEY: z.string().default(""),
    QSTASH_CURRENT_SIGNING_KEY: z.string().default(""),
});

export type EnvironmentVariables = z.infer<typeof envSchema>;

type DenoLike = {
    env?: {
        get(key: string): string | undefined;
    };
};

let source: Record<string, string | undefined> | undefined;
let cached: EnvironmentVariables | undefined;

function readDenoEnvironment(): Record<string, string | undefined> {
    const deno = (globalThis as { Deno?: DenoLike }).Deno;

    if (!deno?.env) {
        throw new Error(
            "Environment variables are not initialized. Call initializeEnvVariables() before using parsedEnvVariables.",
        );
    }

    const values: Record<string, string | undefined> = {};

    for (const key in envSchema.shape) {
        values[key] = deno.env.get(key);
    }

    return values;
}

/**
 * Seeds the environment snapshot for the current isolate.
 *
 * Deno reads `Deno.env` lazily, so the Deno entrypoint does not need to call
 * this. The Worker calls it once per isolate with the `env` bindings.
 */
export function initializeEnvVariables(
    values: Record<string, string | undefined>,
): void {
    source = values;
    cached = undefined;
}

export function getEnvVariables(): EnvironmentVariables {
    cached ??= parseEnvironmentVariables(
        envSchema,
        source ?? readDenoEnvironment(),
    );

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
    has(_target, property) {
        return property in getEnvVariables();
    },
    ownKeys() {
        return Reflect.ownKeys(getEnvVariables());
    },
    getOwnPropertyDescriptor(_target, property) {
        return Object.getOwnPropertyDescriptor(
            getEnvVariables(),
            property,
        );
    },
});

export default parsedEnvVariables;
