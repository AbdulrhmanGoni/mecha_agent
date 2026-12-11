import { initializeEnvVariables } from "../../configurations/parseEnvironmentVariables.ts";
import type { WorkerEnv } from "../env.ts";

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
    values.ENVIRONMENT = env.ENVIRONMENT;

    // Local development convenience only. Production must provide a real
    // secret, which the schema enforces below.
    if (!values.JWT_SECRET_KEY && env.ENVIRONMENT !== "production") {
        values.JWT_SECRET_KEY = "dev-only-insecure-jwt-secret";
    }

    // Same as the JWT fallback above: production must provide SERVER_URL
    // explicitly, so the schema can report it as a missing binding.
    if (!values.SERVER_URL && env.ENVIRONMENT !== "production") {
        values.SERVER_URL = "http://localhost:8787";
    }

    initializeEnvVariables(values);
}
