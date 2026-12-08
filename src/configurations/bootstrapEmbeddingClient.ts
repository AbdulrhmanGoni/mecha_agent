import { Ollama as OllamaClient } from "ollama";
import { GoogleGenAI } from "@google/genai";
import parsedEnvVariables from "./parseEnvironmentVariables.ts";
import { GoogleEmbeddingClient } from "./googleEmbeddingsClient.ts";
import { OllamaEmbeddingClient } from "./ollamaEmbeddingsClient.ts";
import { getTestingClientFactory } from "./testingClients.ts";

export async function bootstrapEmbeddingClient() {
    let embeddingClient: EmbeddingClientInterface;

    switch (parsedEnvVariables.ENVIRONMENT) {
        case "production": {
            if (!parsedEnvVariables.GEMINI_API_KEY) {
                throw new Error("'GEMINI_API_KEY' environment variable is missing");
            }

            const googleGenAI = new GoogleGenAI({ apiKey: parsedEnvVariables.GEMINI_API_KEY });
            embeddingClient = new GoogleEmbeddingClient(googleGenAI);
            break;
        }

        case "development": {
            const ollamaClient = new OllamaClient({ host: parsedEnvVariables.OLLAMA_HOST });
            embeddingClient = new OllamaEmbeddingClient(ollamaClient);
            break;
        }

        case "testing": {
            const testingClientFactory = getTestingClientFactory();

            if (!testingClientFactory) {
                throw new Error(
                    "Testing mocks are not configured. Start the Worker with the testing entrypoint.",
                );
            }

            embeddingClient = testingClientFactory.createEmbeddingClient();
            break;
        }

        default:
            throw new Error("'ENVIRONMENT' environment variable should be neither 'testing', 'development' nor 'production'");
    }

    return embeddingClient
};
