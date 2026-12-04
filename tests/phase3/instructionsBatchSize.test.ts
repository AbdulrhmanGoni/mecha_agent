import { Hono, type Context } from "hono";
import { describe, expect, it, vi } from "vitest";
import insertInstructionsInputValidator from "../../src/validation/instructions/insertInstructionsInputValidator.ts";
import {
    instructionBatchSizeErrorMessage,
    maxInstructionsPerInsert,
} from "../../src/constant/instructions.ts";
import { VectorDatabaseService } from "../../src/services/VectorDatabaseService.ts";

function buildInstructions(count: number): NewInstructionInput[] {
    return Array.from({ length: count }, (_, index) => ({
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

describe("instruction insert batch limit", () => {
    it("accepts a batch sized exactly at the limit", async () => {
        const { post, handler } = buildInstructionsApp();
        const { response, body } = await post(
            buildInstructions(maxInstructionsPerInsert),
        );

        expect(response.status).toBe(201);
        expect(body.result).toBe("inserted");
        expect(handler).toHaveBeenCalledOnce();
    });

    it("rejects an oversized batch with 413 and a clear message", async () => {
        const { post, handler } = buildInstructionsApp();
        const oversizedBatch = buildInstructions(maxInstructionsPerInsert + 1);
        const { response, body } = await post(oversizedBatch);

        expect(response.status).toBe(413);
        expect(body.error).toBe(
            instructionBatchSizeErrorMessage(oversizedBatch.length),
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

describe("VectorDatabaseService instruction batch guard", () => {
    function buildService() {
        const embeddingService = {
            embedText: vi.fn(async () => [0.1, 0.2, 0.3]),
        };
        const dbClient = {
            upsert: vi.fn(async () => ({ status: "completed" })),
        };
        const service = new VectorDatabaseService(
            dbClient as never,
            embeddingService as never,
        );

        return { service, embeddingService, dbClient };
    }

    it("refuses to embed an oversized batch", async () => {
        const { service, embeddingService, dbClient } = buildService();

        await expect(
            service.insert({
                datasetId: "phase3-dataset",
                userEmail: "phase3@example.com",
                instructions: buildInstructions(maxInstructionsPerInsert + 1),
            }),
        ).rejects.toThrow(RangeError);
        expect(embeddingService.embedText).not.toHaveBeenCalled();
        expect(dbClient.upsert).not.toHaveBeenCalled();
    });

    it("embeds and upserts a batch sized exactly at the limit", async () => {
        const { service, embeddingService, dbClient } = buildService();

        await expect(
            service.insert({
                datasetId: "phase3-dataset",
                userEmail: "phase3@example.com",
                instructions: buildInstructions(maxInstructionsPerInsert),
            }),
        ).resolves.toEqual({ status: "completed" });
        expect(embeddingService.embedText).toHaveBeenCalledTimes(
            maxInstructionsPerInsert,
        );
        expect(dbClient.upsert).toHaveBeenCalledOnce();
    });
});
