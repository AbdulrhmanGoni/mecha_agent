import { afterAll, describe, expect, it } from "vitest";
import { Redis } from "@upstash/redis";
import { randomUUID } from "node:crypto";

const url = process.env.UPSTASH_TEST_REDIS_REST_URL;
const token = process.env.UPSTASH_TEST_REDIS_REST_TOKEN;

if (Boolean(url) !== Boolean(token)) {
    throw new Error(
        "Set both UPSTASH_TEST_REDIS_REST_URL and UPSTASH_TEST_REDIS_REST_TOKEN",
    );
}

const redis = url && token ? new Redis({ url, token }) : undefined;
const testPrefix = `__mecha_agent_redis_test__:${randomUUID()}`;
const wait = (milliseconds: number) =>
    new Promise((resolve) => setTimeout(resolve, milliseconds));

describe.skipIf(!redis)("Upstash Redis direct integration", () => {
    afterAll(async () => {
        if (!redis) {
            return;
        }

        const keys = [
            `${testPrefix}:string`,
            `${testPrefix}:json`,
            `${testPrefix}:number`,
            `${testPrefix}:ttl`,
            `${testPrefix}:hash`,
            `${testPrefix}:multi-set`,
            `${testPrefix}:multi-deleted`,
        ];

        await redis!.del(...keys);
    });

    it("round-trips strings, JSON, and numbers", async () => {
        const stringKey = `${testPrefix}:string`;
        const jsonKey = `${testPrefix}:json`;
        const numberKey = `${testPrefix}:number`;

        await redis!.set(stringKey, "hello");
        await redis!.set(jsonKey, { plan: "pro", flags: [true, false] });
        await redis!.set(numberKey, 7);

        expect(await redis!.get<string>(stringKey)).toBe("hello");
        expect(await redis!.get<{ plan: string; flags: boolean[] }>(jsonKey))
            .toEqual({ plan: "pro", flags: [true, false] });
        expect(await redis!.get<number>(numberKey)).toBe(7);
    }, 30_000);

    it("expires keys using millisecond TTLs", async () => {
        const key = `${testPrefix}:ttl`;

        await redis!.set(key, "temporary", { px: 1_000 });
        expect(await redis!.get(key)).toBe("temporary");

        await wait(1_200);
        expect(await redis!.get(key)).toBeNull();
    }, 30_000);

    it("accumulates hash fields and refreshes their TTL atomically", async () => {
        const key = `${testPrefix}:hash`;

        await redis!
            .multi()
            .hincrby(key, "user@example.com", 1)
            .expire(key, 60)
            .exec();

        await redis!.hincrby(key, "user@example.com", 1);

        expect(await redis!.hget<number>(key, "user@example.com")).toBe(2);
        expect(await redis!.hgetall<Record<string, number>>(key)).toEqual({
            "user@example.com": 2,
        });
        expect(await redis!.ttl(key)).toBeGreaterThan(0);
    }, 30_000);

    it("runs SET and DEL in one multi request", async () => {
        const setKey = `${testPrefix}:multi-set`;
        const deleteKey = `${testPrefix}:multi-deleted`;

        await redis!.set(deleteKey, "remove-me");

        const results = await redis!
            .multi()
            .set(setKey, { committed: true })
            .del(deleteKey)
            .exec({ keepErrors: true });

        expect(results.every((result) => !result.error)).toBe(true);
        expect(await redis!.get(setKey)).toEqual({ committed: true });
        expect(await redis!.get(deleteKey)).toBeNull();
    }, 30_000);
});
