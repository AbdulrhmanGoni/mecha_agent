import { afterAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { UpstashKvStore } from "../../src/runtime/upstashKv.ts";

const url = process.env.UPSTASH_TEST_REDIS_REST_URL;
const token = process.env.UPSTASH_TEST_REDIS_REST_TOKEN;

if (Boolean(url) !== Boolean(token)) {
    throw new Error(
        "Set both UPSTASH_TEST_REDIS_REST_URL and UPSTASH_TEST_REDIS_REST_TOKEN",
    );
}

const store = url && token ? UpstashKvStore.fromConfig(url, token) : undefined;
const testPrefix = ["__mecha_agent_phase2_test__", randomUUID()] as const;
const wait = (milliseconds: number) =>
    new Promise((resolve) => setTimeout(resolve, milliseconds));

describe.skipIf(!store)("UpstashKvStore integration", () => {
    afterAll(async () => {
        if (!store) {
            return;
        }

        const cleanup = store.atomic();
        for await (const entry of store.list({ prefix: testPrefix })) {
            cleanup.delete(entry.key);
        }
        expect((await cleanup.commit()).ok).toBe(true);

        const remaining = [];
        for await (const entry of store.list({ prefix: testPrefix })) {
            remaining.push(entry.key);
        }
        expect(remaining).toHaveLength(0);
    });

    it("round-trips strings, JSON, and bigint counters with atomic updates", async () => {
        const stringKey = [...testPrefix, "string"];
        const jsonKey = [...testPrefix, "json"];
        const counterKey = [...testPrefix, "counter"];
        const transactionKey = [...testPrefix, "transaction"];

        await store!.set(stringKey, "hello");
        await store!.set(jsonKey, { plan: "pro", flags: [true, false] });
        await store!.set(counterKey, 7n);

        const result = await store!.atomic()
            .sum(counterKey, 5n)
            .set(transactionKey, { committed: true })
            .commit();

        expect(result.ok).toBe(true);
        expect((await store!.get(stringKey)).value).toBe("hello");
        expect((await store!.get(jsonKey)).value).toEqual({
            plan: "pro",
            flags: [true, false],
        });
        expect((await store!.get(counterKey)).value).toBe(12n);
        expect((await store!.get(transactionKey)).value).toEqual({
            committed: true,
        });
    }, 30_000);

    it("expires keys using millisecond TTLs", async () => {
        const key = [...testPrefix, "ttl"];

        await store!.set(key, "temporary", { expireIn: 1_000 });
        expect((await store!.get(key)).value).toBe("temporary");

        await wait(1_200);
        expect((await store!.get(key)).value).toBeNull();
    }, 30_000);

    it("lists only matching structured key prefixes", async () => {
        const prefix = [...testPrefix, "inferences"];

        await store!.set([...prefix, "user*?@example.com"], 3n);
        await store!.set([...prefix, "another-user@example.com"], 4n);
        await store!.set([...testPrefix, "inferences-old", "not-a-match"], 9n);

        const entries = [];
        for await (const entry of store!.list<bigint>({ prefix })) {
            entries.push(entry);
        }

        expect(entries.map((entry) => entry.key).sort((a, b) =>
            JSON.stringify(a).localeCompare(JSON.stringify(b))
        )).toEqual(
            [
                [...prefix, "another-user@example.com"],
                [...prefix, "user*?@example.com"],
            ].sort((a, b) =>
                JSON.stringify(a).localeCompare(JSON.stringify(b))
            ),
        );
        expect(entries.map((entry) => entry.value).sort()).toEqual([3n, 4n]);
    }, 30_000);
});
