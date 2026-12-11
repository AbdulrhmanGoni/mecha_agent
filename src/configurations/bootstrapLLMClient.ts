import { Ollama as OllamaClient } from "ollama";
import parsedEnvVariables from "./parseEnvironmentVariables.ts";
import { OllamaLLMClient } from "./ollamaLLMClient.ts";
import { GoogleGenAI } from "@google/genai";
import { GoogleLLMClient } from "./googleLLMClient.ts";
import { getTestingClientFactory } from "./testingClients.ts";

export async function bootstrapLLMClient(
    onStreamCompletion?: (completion: Promise<void>) => void,
) {
    let llmClient: LLMClientInterface;

    switch (parsedEnvVariables.ENVIRONMENT) {
        case "production": {
            if (!parsedEnvVariables.GEMINI_API_KEY) {
                throw new Error("'GEMINI_API_KEY' environment variable is missing");
            }

            const googleGenAI = new GoogleGenAI({ apiKey: parsedEnvVariables.GEMINI_API_KEY });
            llmClient = new GoogleLLMClient(googleGenAI, onStreamCompletion);
            break;
        }

        case "development": {
            const ollamaClient = new OllamaClient({ host: parsedEnvVariables.OLLAMA_HOST });
            llmClient = new OllamaLLMClient(ollamaClient, onStreamCompletion);
            break;
        }

        case "testing": {
            const testingClientFactory = getTestingClientFactory();

            if (!testingClientFactory) {
                throw new Error(
                    "Testing mocks are not configured. Start the Worker with the testing entrypoint.",
                );
            }

            llmClient = testingClientFactory.createLLMClient(onStreamCompletion);
            break;
        }

        default:
            throw new Error("'ENVIRONMENT' environment variable should be neither 'testing', 'development' nor 'production'");
    }

    return llmClient
};
