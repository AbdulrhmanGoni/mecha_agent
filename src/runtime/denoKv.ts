import type {
    KVAtomic,
    KVKey,
    KVListEntry,
    KVSetOptions,
    KVStore,
} from "./contracts.ts";

function toDenoKvValue(value: unknown): unknown {
    return typeof value === "bigint" ? new Deno.KvU64(value) : value;
}

function fromDenoKvValue<T>(value: T): T {
    return value instanceof Deno.KvU64
        ? value.value as T
        : value;
}

class DenoKvAtomic implements KVAtomic {
    private operation: Deno.AtomicOperation;

    constructor(kv: Deno.Kv) {
        this.operation = kv.atomic();
    }

    sum(key: KVKey, value: bigint): KVAtomic {
        this.operation = this.operation.sum(key as Deno.KvKey, value);
        return this;
    }

    set(key: KVKey, value: unknown, options?: KVSetOptions): KVAtomic {
        this.operation = this.operation.set(
            key as Deno.KvKey,
            toDenoKvValue(value),
            options,
        );
        return this;
    }

    delete(key: KVKey): KVAtomic {
        this.operation = this.operation.delete(key as Deno.KvKey);
        return this;
    }

    async commit(): Promise<{ ok: boolean }> {
        const result = await this.operation.commit();
        return { ok: result.ok };
    }
}

export class DenoKvStore implements KVStore {
    constructor(private readonly kv: Deno.Kv) {}

    async get<T>(key: KVKey) {
        const entry = await this.kv.get<T>(key as Deno.KvKey);
        return {
            key,
            value: entry.value === null
                ? null
                : fromDenoKvValue(entry.value),
        };
    }

    async getMany<T>(keys: readonly KVKey[]) {
        const entries = await this.kv.getMany<T[]>(
            keys as Deno.KvKey[],
        ) as unknown as Array<{ key: Deno.KvKey; value: T | null }>;

        return entries.map((entry, index) => ({
            key: keys[index],
            value: entry.value === null
                ? null
                : fromDenoKvValue(entry.value),
        }));
    }

    async set(key: KVKey, value: unknown, options?: KVSetOptions) {
        await this.kv.set(key as Deno.KvKey, toDenoKvValue(value), options);
    }

    async delete(key: KVKey) {
        await this.kv.delete(key as Deno.KvKey);
    }

    async *list<T>(
        { prefix }: { prefix: KVKey },
    ): AsyncIterable<KVListEntry<T>> {
        for await (const entry of this.kv.list<T>({
            prefix: prefix as Deno.KvKey,
        })) {
            yield {
                key: entry.key as KVKey,
                value: fromDenoKvValue(entry.value),
            };
        }
    }

    atomic(): KVAtomic {
        return new DenoKvAtomic(this.kv);
    }
}
