import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/phase0/**/*.test.ts", "tests/phase1/**/*.test.ts"],
    environment: "node",
  },
});
