import { QdrantClient } from "qdrant";
import { UTApi } from "uploadthing/server";
import { bootstrapEmbeddingClient } from "../../configurations/bootstrapEmbeddingClient.ts";
import { bootstrapLLMClient } from "../../configurations/bootstrapLLMClient.ts";
import { bootstrapPaymentGatewayClient } from "../../configurations/bootstrapPaymentGatewayClient.ts";
import { createQStashClient } from "../../configurations/qStashClient.ts";
import parsedEnvVariables from "../../configurations/parseEnvironmentVariables.ts";
import { PgDatabaseClient } from "../../runtime/pgDatabase.ts";
import { UpstashKvStore } from "../../runtime/upstashKv.ts";
import type { WorkerEnv } from "../env.ts";
import { initializeWorkerEnv } from "./env.ts";
import type { WorkerRequestLifecycle } from "./lifecycle.ts";
import { WorkerMailsSender } from "./mailsSender.ts";

export async function bootstrapWorkerConfigurations(
    env: WorkerEnv,
    lifecycle: WorkerRequestLifecycle,
) {
    initializeWorkerEnv(env);

    if (env.ENVIRONMENT === "production") {
        const requiredBindings = [
            "JWT_SECRET_KEY",
            "GEMINI_API_KEY",
            "MODEL_NAME",
            "EMBEDDING_MODEL_NAME",
            "SERVER_URL",
            "CLIENT_URL",
            "QSTASH_URL",
            "QSTASH_TOKEN",
            "QSTASH_CURRENT_SIGNING_KEY",
            "QSTASH_NEXT_SIGNING_KEY",
            "UPSTASH_REDIS_REST_URL",
            "UPSTASH_REDIS_REST_TOKEN",
            "VECTOR_DB_HOST",
            "VECTOR_DB_API_KEY",
            "OBJECT_STORAGE_ACCESS_TOKEN",
            "MAIL_SENDER_USER",
            "MAIL_SENDER_PASS",
            "MAIL_SENDER_KEY",
        ] as const;
        const missingBindings = requiredBindings.filter((key) => !env[key]);

        if (missingBindings.length > 0) {
            throw new Error(
                `Missing required production bindings: ${missingBindings.join(", ")}`,
            );
        }
    }

    const connectionString = env.HYPERDRIVE?.connectionString;

    if (!connectionString) {
        throw new Error(
            "HYPERDRIVE binding is not configured. Add a Hyperdrive binding or localConnectionString to wrangler.jsonc.",
        );
    }

    const redisUrl = env.UPSTASH_REDIS_REST_URL;
    const redisToken = env.UPSTASH_REDIS_REST_TOKEN;

    if (!redisUrl || !redisToken) {
        throw new Error(
            "UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are required",
        );
    }

    const llmClient = await bootstrapLLMClient((completion) =>
        lifecycle.defer(completion)
    );
    const embeddingClient = await bootstrapEmbeddingClient();

    const utApi = new UTApi({
        token: parsedEnvVariables.OBJECT_STORAGE_ACCESS_TOKEN,
    });

    const vectorDatabaseClient = new QdrantClient({
        host: parsedEnvVariables.VECTOR_DB_HOST,
        apiKey: parsedEnvVariables.VECTOR_DB_API_KEY,
        port: parsedEnvVariables.VECTOR_DB_PORT,
    });

    const databaseClient = new PgDatabaseClient(connectionString);
    lifecycle.setDatabaseClient(databaseClient);
    const kvStoreClient = UpstashKvStore.fromConfig(redisUrl, redisToken);

    await databaseClient.connect();

    return {
        vectorDatabaseClient,
        databaseClient,
        llmClient,
        embeddingClient,
        utApi,
        kvStoreClient,
        stripePaymentGatewayClient: bootstrapPaymentGatewayClient(kvStoreClient),
        qStashClient: createQStashClient(),
        mailsSender: new WorkerMailsSender(),
    };
}
