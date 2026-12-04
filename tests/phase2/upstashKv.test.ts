import { describe, expect, it, vi } from "vitest";
import { UpstashKvStore } from "../../src/runtime/upstashKv.ts";
import { encodeKey, encodeValue } from "../../src/runtime/kvCodec.ts";

function createRedisDouble() {
    const mget = vi.fn(async (...keys: string[]) =>
        keys.map((): string | null => null)
    );
    const scan = vi.fn(async () => ["0", []] as [string, string[]]);
    const exec = vi.fn(async () => [] as Array<{ result?: unknown; error?: string }>);
    const pipeline = {
        incrby: vi.fn(() => pipeline),
        set: vi.fn(() => pipeline),
        del: vi.fn(() => pipeline),
        exec,
    };
    const multi = vi.fn(() => pipeline);

    return { mget, scan, multi, pipeline, exec };
}

describe("UpstashKvStore", () => {
    it("returns no entries for an empty key list", async () => {
        const redis = createRedisDouble();
        const store = new UpstashKvStore(redis as never);

        await expect(store.getMany([])).resolves.toEqual([]);
        expect(redis.mget).not.toHaveBeenCalled();
    });

    it("reads getMany keys in bounded chunks while preserving order", async () => {
        const redis = createRedisDouble();
        const store = new UpstashKvStore(redis as never);
        const keys = Array.from({ length: 205 }, (_, index) => ["chunk", index] as const);

        const entries = await store.getMany(keys);

        expect(redis.mget.mock.calls.map((call) => call.length)).toEqual([
            100,
            100,
            5,
        ]);
        expect(entries.map((entry) => entry.key)).toEqual(keys);
        expect(entries.every((entry) => entry.value === null)).toBe(true);
    });

    it("decodes scanned entries and skips values deleted mid-scan", async () => {
        const redis = createRedisDouble();
        const store = new UpstashKvStore(redis as never);
        const key = ["published_agent_owner", "agent-id"] as const;

        redis.scan.mockResolvedValueOnce([
            "0",
            [encodeKey(key), encodeKey(["gone"])],
        ]);
        redis.mget.mockResolvedValueOnce([
            encodeValue("owner@example.com"),
            null,
        ]);

        const entries = [];
        for await (const entry of store.list<string>({ prefix: ["published_agent_owner"] })) {
            entries.push(entry);
        }

        expect(entries).toEqual([{ key, value: "owner@example.com" }]);
    });

    it("reads large scan pages in bounded chunks", async () => {
        const redis = createRedisDouble();
        const store = new UpstashKvStore(redis as never);
        const keys = Array.from(
            { length: 205 },
            (_, index) => ["scan-chunk", index] as const,
        );

        redis.scan.mockResolvedValueOnce(["0", keys.map(encodeKey)]);
        redis.mget.mockImplementation(async (...encodedKeys) =>
            encodedKeys.map((encodedKey) => encodeValue(encodedKey))
        );

        const entries = [];
        for await (const entry of store.list<string>({ prefix: ["scan-chunk"] })) {
            entries.push(entry);
        }

        expect(redis.mget.mock.calls.map((call) => call.length)).toEqual([
            100,
            100,
            5,
        ]);
        expect(entries.map((entry) => entry.key)).toEqual(keys);
    });

    it("reports command errors from an atomic commit", async () => {
        const redis = createRedisDouble();
        const store = new UpstashKvStore(redis as never);

        redis.exec.mockResolvedValueOnce([{ result: 1 }, { error: "ERR failed" }]);

        await expect(store.atomic().sum(["counter"], 1n).commit()).resolves.toEqual({
            ok: false,
        });
    });
});
