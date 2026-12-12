import { afterEach, describe, expect, it } from "vitest";
import {
    envSchema,
    getEnvVariables,
    initializeEnvVariables,
    productionRequiredEnvVars,
    resetEnvVariablesForTests,
} from "../../src/configurations/parseEnvironmentVariables.ts";
import { bootstrapWorkerConfigurations } from "../../src/worker/runtime/configurations.ts";
import { WorkerRequestLifecycle } from "../../src/worker/runtime/lifecycle.ts";

const completeProductionEnvironment = {
    ENVIRONMENT: "production",
    ...Object.fromEntries(
        productionRequiredEnvVars.map((key) => [key, `${key}-value`]),
    ),
};

function captureError(fn: () => unknown): Error {
    try {
        fn();
    } catch (error) {
        return error as Error;
    }
    throw new Error("Expected the function to throw");
}

afterEach(() => resetEnvVariablesForTests());

describe("production environment validation", () => {
    it("reports every missing production binding in a single error", () => {
        initializeEnvVariables({ ENVIRONMENT: "production" });

        const error = captureError(() => getEnvVariables());

        expect(error.message).toMatch(/^Missing required production bindings: /);
        for (const key of productionRequiredEnvVars) {
            expect(error.message).toContain(key);
        }
    });

    it("accepts a fully configured production environment without Stripe secrets", () => {
        initializeEnvVariables({ ...completeProductionEnvironment });

        const variables = getEnvVariables();

        expect(variables.ENVIRONMENT).toBe("production");
        expect(variables.GEMINI_API_KEY).toBe("GEMINI_API_KEY-value");
        expect(variables.UPSTASH_REDIS_REST_URL).toBe("UPSTASH_REDIS_REST_URL-value");
        expect(variables.STRIPE_SECRET_KEY).toBeUndefined();
    });

    it("treats empty production values as missing", () => {
        initializeEnvVariables({
            ...completeProductionEnvironment,
            GEMINI_API_KEY: "",
            QSTASH_TOKEN: "",
        });

        const error = captureError(() => getEnvVariables());

        expect(error.message).toContain("GEMINI_API_KEY");
        expect(error.message).toContain("QSTASH_TOKEN");
        expect(error.message).not.toContain("JWT_SECRET_KEY");
    });

    it("fails Worker startup with one error listing every missing binding", async () => {
        const lifecycle = new WorkerRequestLifecycle();

        const error = await bootstrapWorkerConfigurations(
            { ENVIRONMENT: "production" },
            lifecycle,
        ).catch((e: unknown) => e as Error);

        expect(error).toBeInstanceOf(Error);
        for (const key of productionRequiredEnvVars) {
            expect((error as Error).message).toContain(key);
        }
    });

    it("flags missing production keys through envSchema directly", () => {
        const error = captureError(() =>
            envSchema.parse({
                ENVIRONMENT: "production",
                JWT_SECRET_KEY: "secret",
                VECTOR_DB_HOST: "localhost",
            }),
        ) as unknown as { issues: Array<{ path: Array<string | number> }> };

        const paths = error.issues.map((issue) => issue.path[0]);
        expect(paths).toContain("GEMINI_API_KEY");
        expect(paths).toContain("QSTASH_TOKEN");
        expect(paths).toContain("UPSTASH_REDIS_REST_URL");
        expect(paths).toContain("MAIL_SENDER_KEY");
    });
});

describe("non-production environment validation", () => {
    it.each(["development", "testing"] as const)(
        "starts %s without QStash, mail, or Stripe secrets",
        (environment) => {
            initializeEnvVariables({
                ENVIRONMENT: environment,
                VECTOR_DB_HOST: "localhost",
                JWT_SECRET_KEY: "secret",
            });

            const variables = getEnvVariables();

            expect(variables.ENVIRONMENT).toBe(environment);
            expect(variables.GEMINI_API_KEY).toBeUndefined();
            expect(variables.QSTASH_URL).toBe("");
            expect(variables.MAIL_SENDER_KEY).toBeUndefined();
            expect(variables.STRIPE_SECRET_KEY).toBeUndefined();
        },
    );

    it("still requires Redis to build the Worker", async () => {
        const lifecycle = new WorkerRequestLifecycle();

        await expect(
            bootstrapWorkerConfigurations(
                {
                    ENVIRONMENT: "development",
                    VECTOR_DB_HOST: "localhost",
                    HYPERDRIVE: {
                        connectionString: "postgres://localhost:5432/db",
                    },
                },
                lifecycle,
            ),
        ).rejects.toThrow(
            "UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are required",
        );
    });
});

describe("environment snapshot reuse", () => {
    it("keeps the parsed snapshot when the Worker repeats identical bindings", () => {
        const bindings = {
            ENVIRONMENT: "testing",
            VECTOR_DB_HOST: "localhost",
            JWT_SECRET_KEY: "snapshot-secret",
        };

        initializeEnvVariables(bindings);
        const first = getEnvVariables();

        initializeEnvVariables({ ...bindings });

        expect(getEnvVariables()).toBe(first);
    });

    it("re-parses when the bindings change", () => {
        initializeEnvVariables({
            ENVIRONMENT: "testing",
            VECTOR_DB_HOST: "localhost",
            JWT_SECRET_KEY: "snapshot-secret",
        });
        const first = getEnvVariables();

        initializeEnvVariables({
            ENVIRONMENT: "testing",
            VECTOR_DB_HOST: "localhost",
            JWT_SECRET_KEY: "another-secret",
        });

        expect(getEnvVariables()).not.toBe(first);
    });
});
