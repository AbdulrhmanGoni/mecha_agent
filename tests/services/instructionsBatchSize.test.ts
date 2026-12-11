import { Hono, type Context } from "hono";
import { describe, expect, it, vi } from "vitest";
import insertInstructionsInputValidator from "../../src/validation/instructions/insertInstructionsInputValidator.ts";
import updateInstructionsInputValidator from "../../src/validation/instructions/updateInstructionsInputValidator.ts";
import {
    instructionBatchSizeErrorMessage,
    maxInstructionsPerBatch,
} from "../../src/constant/instructions.ts";
import { VectorDatabaseService } from "../../src/services/VectorDatabaseService.ts";

function buildInstructions(count: number): NewInstructionInput[] {
    return Array.from({ length: count }, (_, index) => ({
        prompt: `Prompt ${index}`,
        response: `Response ${index}`,
    }));
}

function buildUpdateInstructions(count: number): UpdateInstructionInput[] {
    return Array.from({ length: count }, (_, index) => ({
        id: `instruction-${index}`,
        prompt: `Prompt ${index}`,
        response: `Response ${index}`,
    }));
}

function buildInstructionsApp() {
    const app = new Hono();
    const handler = vi.fn((c: Context) => c.json({ result: "inserted" }, 201));

    app.post("/instructions", insertInstructionsInputValidator, handler);

    const post = async (payload: unknown) => {
        const response = await app.request("/instructions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
        });

        return {
            response,
            body: (await response.json()) as { error?: string; result?: string },
        };
    };

    return { post, handler };
}

function buildUpdateInstructionsApp() {
    const app = new Hono();
    const handler = vi.fn((c: Context) => c.json({ result: "updated" }));

    app.patch("/instructions", updateInstructionsInputValidator, handler);

    const patch = async (payload: unknown) => {
        const response = await app.request("/instructions", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
        });

        return {
            response,
            body: (await response.json()) as { error?: string; result?: string },
        };
    };

    return { patch, handler };
}

describe("instruction insert batch limit", () => {
    it("accepts a batch sized exactly at the limit", async () => {
        const { post, handler } = buildInstructionsApp();
        const { response, body } = await post(
            buildInstructions(maxInstructionsPerBatch),
        );

        expect(response.status).toBe(201);
        expect(body.result).toBe("inserted");
        expect(handler).toHaveBeenCalledOnce();
    });

    it("rejects an oversized batch with 413 and a clear message", async () => {
        const { post, handler } = buildInstructionsApp();
        const oversizedBatch = buildInstructions(maxInstructionsPerBatch + 1);
        const { response, body } = await post(oversizedBatch);

        expect(response.status).toBe(413);
        expect(body.error).toBe(
            instructionBatchSizeErrorMessage(oversizedBatch.length, "insert"),
        );
        expect(handler).not.toHaveBeenCalled();
    });

    it("still rejects empty batches", async () => {
        const { post, handler } = buildInstructionsApp();
        const { response, body } = await post([]);

        expect(response.status).toBe(400);
        expect(body.error).toContain("at least one instruction");
        expect(handler).not.toHaveBeenCalled();
    });

    it("still rejects malformed instructions", async () => {
        const { post, handler } = buildInstructionsApp();
        const { response } = await post([{ prompt: "prompt without response" }]);

        expect(response.status).toBe(400);
        expect(handler).not.toHaveBeenCalled();
    });
});

describe("instruction update batch limit", () => {
    it("accepts a batch sized exactly at the limit", async () => {
        const { patch, handler } = buildUpdateInstructionsApp();
        const { response, body } = await patch(
            buildUpdateInstructions(maxInstructionsPerBatch),
        );

        expect(response.status).toBe(200);
        expect(body.result).toBe("updated");
        expect(handler).toHaveBeenCalledOnce();
    });

    it("rejects an oversized batch with 413 and a clear message", async () => {
        const { patch, handler } = buildUpdateInstructionsApp();
        const oversizedBatch = buildUpdateInstructions(
            maxInstructionsPerBatch + 1,
        );
        const { response, body } = await patch(oversizedBatch);

        expect(response.status).toBe(413);
        expect(body.error).toBe(
            instructionBatchSizeErrorMessage(oversizedBatch.length, "update"),
        );
        expect(handler).not.toHaveBeenCalled();
    });

    it("still rejects empty batches", async () => {
        const { patch, handler } = buildUpdateInstructionsApp();
        const { response, body } = await patch([]);

        expect(response.status).toBe(400);
        expect(body.error).toContain("at least one instruction");
        expect(handler).not.toHaveBeenCalled();
    });

    it("still rejects malformed instructions", async () => {
        const { patch, handler } = buildUpdateInstructionsApp();
        const { response } = await patch([{ prompt: "prompt without id" }]);

        expect(response.status).toBe(400);
        expect(handler).not.toHaveBeenCalled();
    });
});

describe("VectorDatabaseService instruction batch guard", () => {
    function buildService() {
        const embeddingClient: EmbeddingClientInterface = {
            embeddingDimensions: 384,
            embedText: vi.fn(async () => [0.1, 0.2, 0.3]),
        };
        const dbClient = {
            retrieve: vi.fn(
                async (_collection: string, { ids }: { ids: string[] }) =>
                    ids.map((id) => ({
                        id,
                        payload: {
                            id,
                            prompt: `Prompt ${id}`,
                            response: `Response ${id}`,
                        },
                    })),
            ),
            upsert: vi.fn(async () => ({ status: "completed" })),
        };
        const service = new VectorDatabaseService(
            dbClient as never,
            embeddingClient,
        );

        return { service, embeddingClient, dbClient };
    }

    it("refuses to embed an oversized insert batch", async () => {
        const { service, embeddingClient, dbClient } = buildService();

        await expect(
            service.insert({
                datasetId: "services-dataset",
                userEmail: "services@example.com",
                instructions: buildInstructions(maxInstructionsPerBatch + 1),
            }),
        ).rejects.toThrow(RangeError);
        expect(embeddingClient.embedText).not.toHaveBeenCalled();
        expect(dbClient.upsert).not.toHaveBeenCalled();
    });

    it("embeds and upserts an insert batch sized exactly at the limit", async () => {
        const { service, embeddingClient, dbClient } = buildService();

        await expect(
            service.insert({
                datasetId: "services-dataset",
                userEmail: "services@example.com",
                instructions: buildInstructions(maxInstructionsPerBatch),
            }),
        ).resolves.toEqual({ status: "completed" });
        expect(embeddingClient.embedText).toHaveBeenCalledTimes(
            maxInstructionsPerBatch,
        );
        expect(dbClient.upsert).toHaveBeenCalledOnce();
    });

    it("refuses to re-embed an oversized update batch", async () => {
        const { service, embeddingClient, dbClient } = buildService();

        await expect(
            service.update(buildUpdateInstructions(maxInstructionsPerBatch + 1)),
        ).rejects.toThrow(RangeError);
        expect(dbClient.retrieve).not.toHaveBeenCalled();
        expect(embeddingClient.embedText).not.toHaveBeenCalled();
        expect(dbClient.upsert).not.toHaveBeenCalled();
    });

    it("re-embeds and upserts an update batch sized exactly at the limit", async () => {
        const { service, embeddingClient, dbClient } = buildService();

        await expect(
            service.update(buildUpdateInstructions(maxInstructionsPerBatch)),
        ).resolves.toEqual({ status: "completed" });
        expect(dbClient.retrieve).toHaveBeenCalledOnce();
        expect(embeddingClient.embedText).toHaveBeenCalledTimes(
            maxInstructionsPerBatch,
        );
        expect(dbClient.upsert).toHaveBeenCalledOnce();
    });
});
