import { existsSync } from "node:fs";
import process from "node:process";

const envFile = "docker/.env.development";

if (existsSync(envFile)) {
    process.loadEnvFile(envFile);
}

const configuredHost = process.env.OLLAMA_HOST ?? "http://127.0.0.1:11434";
const host = (
    /^https?:\/\//.test(configuredHost)
        ? configuredHost
        : `http://${configuredHost}`
).replace(/\/$/, "");
const models = [
    process.env.EMBEDDING_MODEL_NAME ?? "all-minilm:l6-v2",
    process.env.MODEL_NAME ?? "qwen2.5:3b-instruct",
];

for (const model of models) {
    console.log(`Pulling '${model}' from ${host}...`);

    const response = await fetch(`${host}/api/pull`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model, stream: false }),
    });

    if (!response.ok) {
        throw new Error(
            `Ollama rejected '${model}' (${response.status}): ${
                await response.text()
            }`,
        );
    }

    console.log(`Pulled '${model}'.`);
}
