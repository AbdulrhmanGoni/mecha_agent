export const datasetsCollection = "datasets";

export const embeddingDimensions = {
    google: 768,
    ollama: 384
}

export type EmbeddingProvider = keyof typeof embeddingDimensions;

export function embeddingProviderForEnvironment(
    environment: "development" | "testing" | "production",
): EmbeddingProvider {
    return environment === "production" ? "google" : "ollama";
}
