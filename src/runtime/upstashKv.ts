import { Redis } from "@upstash/redis";
import type {
    KVAtomic,
    KVKey,
    KVListEntry,
    KVSetOptions,
    KVStore,
} from "./contracts.ts";
import {
    decodeKey,
    decodeValue,
    encodeKey,
    encodePrefix,
    encodeValue,
} from "./kvCodec.ts";

type MultiPipeline = {
    incrby(key: string, value: number): MultiPipeline;
    set(key: string, value: string, options?: { px?: number }): MultiPipeline;
    del(key: string): MultiPipeline;
    exec(options: { keepErrors: true }): Promise<
        Array<{ result?: unknown; error?: string }>
    >;
};

class UpstashAtomic implements KVAtomic {
    private readonly operations: Array<(pipeline: MultiPipeline) => void> = [];

    constructor(private readonly redis: Redis) {}

    sum(key: KVKey, value: bigint): KVAtomic {
        if (
            value > BigInt(Number.MAX_SAFE_INTEGER) ||
            value < BigInt(Number.MIN_SAFE_INTEGER)
        ) {
            throw new Error("KV counters must fit into a JavaScript safe integer");
        }

        this.operations.push((pipeline) =>
            pipeline.incrby(encodeKey(key), Number(value)),
        );
        return this;
    }

    set(key: KVKey, value: unknown, options?: KVSetOptions): KVAtomic {
        const encoded = encodeValue(value);
        this.operations.push((pipeline) => {
            if (options?.expireIn !== undefined) {
                pipeline.set(encodeKey(key), encoded, { px: options.expireIn });
            } else {
                pipeline.set(encodeKey(key), encoded);
            }
        });
        return this;
    }

    delete(key: KVKey): KVAtomic {
        this.operations.push((pipeline) => pipeline.del(encodeKey(key)));
        return this;
    }

    async commit(): Promise<{ ok: boolean }> {
        if (this.operations.length === 0) {
            return { ok: true };
        }

        const pipeline = this.redis.multi() as unknown as MultiPipeline;
        for (const operation of this.operations) {
            operation(pipeline);
        }

        const results = await pipeline.exec({ keepErrors: true });
        return { ok: results.every((result) => !result?.error) };
    }
}

export class UpstashKvStore implements KVStore {
    constructor(private readonly redis: Redis) {}

    static fromConfig(url: string, token: string): UpstashKvStore {
        return new UpstashKvStore(
            new Redis({
                url,
                token,
                automaticDeserialization: false,
            }),
        );
    }

    async get<T>(key: KVKey) {
        const raw = await this.redis.get<string>(encodeKey(key));
        return { key, value: decodeValue<T>(raw) };
    }

    async getMany<T>(keys: readonly KVKey[]) {
        if (keys.length === 0) {
            return [];
        }

        const encodedKeys = keys.map(encodeKey);
        const values = await this.redis.mget<(string | null)[]>(...encodedKeys);

        return keys.map((key, index) => ({
            key,
            value: decodeValue<T>(values[index]),
        }));
    }

    async set(key: KVKey, value: unknown, options?: KVSetOptions) {
        const encoded = encodeValue(value);

        if (options?.expireIn !== undefined) {
            await this.redis.set(encodeKey(key), encoded, {
                px: options.expireIn,
            });
        } else {
            await this.redis.set(encodeKey(key), encoded);
        }
    }

    async delete(key: KVKey) {
        await this.redis.del(encodeKey(key));
    }

    async *list<T>({ prefix }: { prefix: KVKey }): AsyncIterable<KVListEntry<T>> {
        let cursor = "0";
        const match = `${encodePrefix(prefix)}*`;

        do {
            const [nextCursor, encodedKeys] = await this.redis.scan(cursor, {
                match,
                count: 100,
            });
            cursor = nextCursor;

            if (encodedKeys.length === 0) {
                continue;
            }

            const values = await this.redis.mget<(string | null)[]>(
                ...encodedKeys,
            );

            for (let index = 0; index < encodedKeys.length; index++) {
                const value = decodeValue<T>(values[index]);

                if (value !== null) {
                    yield { key: decodeKey(encodedKeys[index]), value };
                }
            }
        } while (cursor !== "0");
    }

    atomic(): KVAtomic {
        return new UpstashAtomic(this.redis);
    }
}
