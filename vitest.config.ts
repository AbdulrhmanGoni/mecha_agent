import { defineConfig } from "vitest/config";

export default defineConfig({
    test: {
        include: [
            "tests/unit/**/*.test.ts",
            "tests/phase1/**/*.test.ts",
            "tests/phase2/**/*.test.ts",
            "tests/phase3/**/*.test.ts",
        ],
        environment: "node",
    },
});
