import { Redis } from "@upstash/redis";
import { QdrantClient } from "qdrant";
import { UTApi } from "uploadthing/server";
import { bootstrapModelClients } from "../../configurations/bootstrapModelClients.ts";
import { bootstrapPaymentGatewayClient } from "../../configurations/bootstrapPaymentGatewayClient.ts";
import { createQStashClient } from "../../configurations/qStashClient.ts";
import parsedEnvVariables, { getEnvVariables } from "../../configurations/parseEnvironmentVariables.ts";
import { PgDatabaseClient } from "../../runtime/pgDatabase.ts";
import type { WorkerEnv } from "../env.ts";
import { initializeWorkerEnv } from "./env.ts";
import type { WorkerRequestLifecycle } from "./lifecycle.ts";
import { WorkerMailsSender } from "./mailsSender.ts";

export async function bootstrapWorkerConfigurations(
    env: WorkerEnv,
    lifecycle: WorkerRequestLifecycle,
) {
    initializeWorkerEnv(env);

    // Fail fast with a single error listing every missing production
    // binding. Validation lives in the environment schema
    // (productionRequiredEnvVars); forcing the parse here means the Redis
    // and Hyperdrive checks below only run for fully configured envs.
    getEnvVariables();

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

    const { llmClient, embeddingClient } = bootstrapModelClients((completion) =>
        lifecycle.defer(completion)
    );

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
    const redis = new Redis({ url: redisUrl, token: redisToken });

    await databaseClient.connect();

    return {
        vectorDatabaseClient,
        databaseClient,
        llmClient,
        embeddingClient,
        utApi,
        redis,
        stripePaymentGatewayClient: bootstrapPaymentGatewayClient(),
        qStashClient: createQStashClient(),
        mailsSender: new WorkerMailsSender(),
    };
}
