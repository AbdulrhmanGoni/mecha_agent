import { defineConfig } from "vitest/config";

export default defineConfig({
    test: {
        include: [
            "tests/unit/**/*.test.ts",
            "tests/runtime/**/*.test.ts",
            "tests/kv/**/*.test.ts",
            "tests/services/**/*.test.ts",
        ],
        environment: "node",
    },
});
