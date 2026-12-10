import { defineConfig } from "vitest/config";

/**
 * End-to-end suite: starts the Docker test services, migrates the test
 * database, boots the Worker with `wrangler dev --env testing`, and runs the
 * HTTP tests against it. The live Redis integration suites also run here
 * because the services are available in this pass.
 */
export default defineConfig({
    test: {
        include: [
            "tests/e2e/index.test.ts",
            "tests/kv/**/*.integration.test.ts",
        ],
        environment: "node",
        fileParallelism: false,
        testTimeout: 30_000,
        hookTimeout: 120_000,
        globalSetup: ["tests/e2e/globalSetup.ts"],
        env: {
            E2E_BASE_URL: "http://127.0.0.1:8787",
        },
    },
});
