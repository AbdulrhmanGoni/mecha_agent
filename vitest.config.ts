import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/phase0/**/*.test.ts"],
    environment: "node",
  },
});
