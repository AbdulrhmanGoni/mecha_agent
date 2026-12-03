import { GoogleGenAI } from "@google/genai";
import { Redis } from "@upstash/redis";
import { Client } from "pg";
import { QdrantClient } from "qdrant";
import { UTApi } from "uploadthing/server";
import type { WorkerEnv } from "./env.ts";

export type SpikeResult = {
  ok: boolean;
  error?: string;
  durationMs?: number;
  [key: string]: unknown;
};

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function elapsed(startedAt: number) {
  return Math.round(performance.now() - startedAt);
}

export async function runPostgresSpike(env: WorkerEnv): Promise<SpikeResult> {
  const connectionString = env.HYPERDRIVE?.connectionString;

  if (!connectionString) {
    return { ok: false, error: "HYPERDRIVE binding is not configured" };
  }

  const client = new Client({ connectionString });
  const startedAt = performance.now();

  try {
    await client.connect();

    const ping = await client.query(
      "SELECT 1::int AS ok, NOW() AS now, current_database() AS database",
    );

    await client.query("BEGIN");
    await client.query("CREATE TEMP TABLE phase0_spike (id integer)");
    await client.query("INSERT INTO phase0_spike VALUES (1)");
    const transaction = await client.query(
      "SELECT COUNT(*)::int AS count FROM phase0_spike",
    );
    await client.query("ROLLBACK");

    return {
      ok: true,
      ping: ping.rows[0],
      transaction: transaction.rows[0],
      durationMs: elapsed(startedAt),
    };
  } catch (error) {
    return { ok: false, error: errorMessage(error), durationMs: elapsed(startedAt) };
  } finally {
    await client.end().catch(() => undefined);
  }
}

export async function runQdrantSpike(env: WorkerEnv): Promise<SpikeResult> {
  const host = env.VECTOR_DB_HOST;

  if (!host) {
    return { ok: false, error: "VECTOR_DB_HOST is not configured" };
  }

  const port = env.VECTOR_DB_PORT ? Number(env.VECTOR_DB_PORT) : undefined;
  const apiKey = env.VECTOR_DB_API_KEY || undefined;
  const hasProtocol = host.startsWith("http://") || host.startsWith("https://");
  const client = hasProtocol
    ? new QdrantClient({ url: host, apiKey })
    : new QdrantClient({ host, port, apiKey, https: Boolean(apiKey) });
  const startedAt = performance.now();

  try {
    const collections = await client.getCollections();

    return {
      ok: true,
      host,
      port,
      collections: collections.collections.map((collection) => collection.name),
      durationMs: elapsed(startedAt),
    };
  } catch (error) {
    return { ok: false, error: errorMessage(error), durationMs: elapsed(startedAt) };
  }
}

export async function runGeminiSpike(env: WorkerEnv): Promise<SpikeResult> {
  if (!env.GEMINI_API_KEY) {
    return { ok: false, error: "GEMINI_API_KEY is not configured" };
  }

  const model = env.GEMINI_MODEL_NAME || "gemini-2.5-flash";
  const googleGenAI = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
  const startedAt = performance.now();

  try {
    const stream = await googleGenAI.models.generateContentStream({
      model,
      contents: "Say hello in exactly five words.",
    });

    let text = "";
    let chunks = 0;

    for await (const chunk of stream) {
      chunks += 1;
      text += chunk.text ?? "";
    }

    return { ok: true, model, chunks, text, durationMs: elapsed(startedAt) };
  } catch (error) {
    return { ok: false, error: errorMessage(error), durationMs: elapsed(startedAt) };
  }
}

export async function runUploadThingSpike(env: WorkerEnv): Promise<SpikeResult> {
  if (!env.OBJECT_STORAGE_ACCESS_TOKEN) {
    return { ok: false, error: "OBJECT_STORAGE_ACCESS_TOKEN is not configured" };
  }

  const utApi = new UTApi({ token: env.OBJECT_STORAGE_ACCESS_TOKEN });
  const startedAt = performance.now();

  try {
    const result = await utApi.listFiles({ limit: 1 });

    return {
      ok: true,
      fileCount: result.files.length,
      hasMore: result.hasMore,
      durationMs: elapsed(startedAt),
    };
  } catch (error) {
    return { ok: false, error: errorMessage(error), durationMs: elapsed(startedAt) };
  }
}

export async function runRedisSpike(env: WorkerEnv): Promise<SpikeResult> {
  if (!env.UPSTASH_REDIS_REST_URL || !env.UPSTASH_REDIS_REST_TOKEN) {
    return {
      ok: false,
      error: "UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are not configured",
    };
  }

  const redis = new Redis({
    url: env.UPSTASH_REDIS_REST_URL,
    token: env.UPSTASH_REDIS_REST_TOKEN,
  });
  const startedAt = performance.now();

  try {
    const pong = await redis.ping();
    const key = `phase0:spike:${Date.now()}`;

    await redis.set(key, { hello: "world" }, { ex: 60 });
    const roundTrip = await redis.get<{ hello: string }>(key);
    await redis.del(key);

    return { ok: pong === "PONG", ping: pong, roundTrip, durationMs: elapsed(startedAt) };
  } catch (error) {
    return { ok: false, error: errorMessage(error), durationMs: elapsed(startedAt) };
  }
}

export async function runSentrySpike(env: WorkerEnv): Promise<SpikeResult> {
  if (!env.SENTRY_DSN) {
    return { ok: false, error: "SENTRY_DSN is not configured" };
  }

  const startedAt = performance.now();

  try {
    const Sentry = await import("@sentry/cloudflare");
    const eventId = Sentry.captureException(new Error("Phase 0 Sentry spike"));
    await Sentry.flush(2000);

    return { ok: true, eventId, durationMs: elapsed(startedAt) };
  } catch (error) {
    return { ok: false, error: errorMessage(error), durationMs: elapsed(startedAt) };
  }
}
