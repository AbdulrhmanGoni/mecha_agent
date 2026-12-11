import { GoogleGenAI } from "@google/genai";
import { Ollama as OllamaClient } from "ollama";
import { embeddingProviderForEnvironment } from "../constant/vectorDB.ts";
import { GoogleEmbeddingClient } from "./googleEmbeddingsClient.ts";
import { GoogleLLMClient } from "./googleLLMClient.ts";
import { OllamaEmbeddingClient } from "./ollamaEmbeddingsClient.ts";
import { OllamaLLMClient } from "./ollamaLLMClient.ts";
import parsedEnvVariables from "./parseEnvironmentVariables.ts";
import { getTestingClientFactory } from "./testingClients.ts";

export function bootstrapModelClients(
    onStreamCompletion?: (completion: Promise<void>) => void,
): {
    llmClient: LLMClientInterface;
    embeddingClient: EmbeddingClientInterface;
} {
    if (parsedEnvVariables.ENVIRONMENT === "testing") {
        const testingClientFactory = getTestingClientFactory();

        if (!testingClientFactory) {
            throw new Error(
                "Testing mocks are not configured. Start the Worker with the testing entrypoint.",
            );
        }

        return {
            llmClient: testingClientFactory.createLLMClient(onStreamCompletion),
            embeddingClient: testingClientFactory.createEmbeddingClient(),
        };
    }

    const provider = embeddingProviderForEnvironment(parsedEnvVariables.ENVIRONMENT);

    if (provider === "google") {
        if (!parsedEnvVariables.GEMINI_API_KEY) {
            throw new Error("'GEMINI_API_KEY' environment variable is missing");
        }

        const googleGenAI = new GoogleGenAI({ apiKey: parsedEnvVariables.GEMINI_API_KEY });

        return {
            llmClient: new GoogleLLMClient(googleGenAI, onStreamCompletion),
            embeddingClient: new GoogleEmbeddingClient(googleGenAI),
        };
    }

    const ollamaClient = new OllamaClient({ host: parsedEnvVariables.OLLAMA_HOST });

    return {
        llmClient: new OllamaLLMClient(ollamaClient, onStreamCompletion),
        embeddingClient: new OllamaEmbeddingClient(ollamaClient),
    };
}
