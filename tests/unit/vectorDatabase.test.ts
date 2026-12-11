import { describe, expect, it } from "vitest";
import {
    embeddingDimensions,
    embeddingProviderForEnvironment,
} from "../../src/constant/vectorDB.ts";

describe("vector database embedding dimensions", () => {
    it("uses Google dimensions in production", () => {
        const provider = embeddingProviderForEnvironment("production");

        expect(provider).toBe("google");
        expect(embeddingDimensions[provider]).toBe(768);
    });

    it("uses Ollama dimensions outside production", () => {
        for (const environment of ["development", "testing"] as const) {
            const provider = embeddingProviderForEnvironment(environment);

            expect(provider).toBe("ollama");
            expect(embeddingDimensions[provider]).toBe(384);
        }
    });
});
