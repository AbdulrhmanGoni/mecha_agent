import { existsSync } from "node:fs";
import process from "node:process";
import { z } from "zod";
import {
    datasetsCollection,
    embeddingDimensions,
    embeddingProviderForEnvironment,
} from "../src/constant/vectorDB.ts";

const envFile = "docker/.env.development";

if (existsSync(envFile)) {
    process.loadEnvFile(envFile);
}

const envSchema = z.object({
    ENVIRONMENT: z.enum(["development", "testing", "production"]).default(
        "development",
    ),
    VECTOR_DB_HOST: z.string().default("127.0.0.1"),
    VECTOR_DB_PORT: z.coerce.number().default(6333),
    VECTOR_DB_API_KEY: z.string().optional(),
});

const env = envSchema.parse(process.env);
const embeddingProvider = embeddingProviderForEnvironment(env.ENVIRONMENT);
const embeddingDimension = embeddingDimensions[embeddingProvider];
const url = new URL(
    /^https?:\/\//.test(env.VECTOR_DB_HOST)
        ? env.VECTOR_DB_HOST
        : `http://${env.VECTOR_DB_HOST}`,
);

if (!url.port) {
    url.port = String(env.VECTOR_DB_PORT);
}

const baseUrl = url.origin;
const headers: Record<string, string> = {
    "Content-Type": "application/json",
};

if (env.VECTOR_DB_API_KEY) {
    headers["api-key"] = env.VECTOR_DB_API_KEY;
}

async function request(
    path: string,
    init: RequestInit = {},
): Promise<Response> {
    return await fetch(`${baseUrl}${path}`, {
        ...init,
        headers: { ...headers, ...init.headers },
    });
}

const collectionResponse = await request(
    `/collections/${datasetsCollection}`,
);

if (collectionResponse.ok) {
    console.log(`Qdrant collection '${datasetsCollection}' already exists.`);
    process.exit(0);
}

if (collectionResponse.status !== 404) {
    throw new Error(
        `Could not inspect Qdrant collection '${datasetsCollection}' (${collectionResponse.status}): ${
            await collectionResponse.text()
        }`,
    );
}

console.log(
    `Creating Qdrant collection '${datasetsCollection}' with ${embeddingDimension} dimensions (${embeddingProvider} embeddings).`,
);

const createResponse = await request(`/collections/${datasetsCollection}`, {
    method: "PUT",
    body: JSON.stringify({
        vectors: {
            size: embeddingDimension,
            distance: "Cosine",
            on_disk: true,
        },
        on_disk_payload: true,
        hnsw_config: {
            m: 0,
            payload_m: 16,
            on_disk: true,
        },
    }),
});

if (!createResponse.ok) {
    throw new Error(
        `Could not create Qdrant collection '${datasetsCollection}' (${createResponse.status}): ${
            await createResponse.text()
        }`,
    );
}

for (const [fieldName, isTenant] of [
    ["datasetId", true],
    ["userEmail", true],
] as const) {
    const indexResponse = await request(
        `/collections/${datasetsCollection}/index?wait=true`,
        {
            method: "PUT",
            body: JSON.stringify({
                field_name: fieldName,
                field_schema: {
                    type: "keyword",
                    is_tenant: isTenant,
                },
            }),
        },
    );

    if (!indexResponse.ok) {
        throw new Error(
            `Could not create the '${fieldName}' payload index (${indexResponse.status}): ${
                await indexResponse.text()
            }`,
        );
    }
}

console.log(`Created Qdrant collection '${datasetsCollection}'.`);
