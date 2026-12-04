import { initializeEnvVariables } from "../../configurations/parseEnvironmentVariables.ts";
import type { WorkerEnv } from "../env.ts";

export type DatabaseEnv = {
    DB_HOST: string;
    DB_PORT?: string;
    DB_NAME: string;
    DB_USERNAME: string;
    DB_PASSWORD: string;
    DB_REQUIRE_SSL_MODE?: string;
};

/**
 * Extracts the individual DB_* values from the Hyperdrive connection string.
 * The Worker passes the original connection string to `pg`; these values only
 * satisfy the shared environment schema.
 */
export function databaseEnvFromConnectionString(
    connectionString: string,
): DatabaseEnv {
    const url = new URL(connectionString);
    const sslMode = url.searchParams.get("sslmode") ?? undefined;

    return {
        DB_HOST: url.hostname,
        DB_PORT: url.port || undefined,
        DB_NAME: decodeURIComponent(url.pathname.replace(/^\//, "")),
        DB_USERNAME: decodeURIComponent(url.username),
        DB_PASSWORD: decodeURIComponent(url.password),
        DB_REQUIRE_SSL_MODE: sslMode,
    };
}

function stringBindings(env: WorkerEnv): Record<string, string | undefined> {
    const values: Record<string, string | undefined> = {};

    for (const [key, value] of Object.entries(env)) {
        // Wrangler turns an unset `.dev.vars` entry into an empty string.
        // Treat it as unset so schema defaults apply.
        if (typeof value === "string" && value !== "") {
            values[key] = value;
        }
    }

    return values;
}

export function initializeWorkerEnv(env: WorkerEnv): void {
    if (
        env.ENVIRONMENT !== "development" &&
        env.ENVIRONMENT !== "testing" &&
        env.ENVIRONMENT !== "production"
    ) {
        throw new Error(
            "ENVIRONMENT must be explicitly set to development, testing, or production",
        );
    }

    const values = stringBindings(env);
    const environment = env.ENVIRONMENT;
    values.ENVIRONMENT = environment;

    const connectionString = env.HYPERDRIVE?.connectionString;

    if (connectionString) {
        Object.assign(values, databaseEnvFromConnectionString(connectionString));
    }

    // Local development convenience only. Production must provide a real
    // secret, which the schema enforces below.
    if (!values.JWT_SECRET_KEY && environment !== "production") {
        values.JWT_SECRET_KEY = "dev-only-insecure-jwt-secret";
    }

    if (!values.SERVER_URL) {
        values.SERVER_URL = "http://localhost:8787";
    }

    initializeEnvVariables(values);
}
