import { describe, expect, it } from "vitest";
import { DenoKvStore } from "../../src/runtime/denoKv.ts";

class KvU64 {
    constructor(readonly value: bigint) {}
}

type U64Constructor = new (value: bigint) => { value: bigint };
type DenoKvGlobal = { Deno?: { KvU64?: U64Constructor } };

// The adapter uses the Deno global for U64 values. Under Node the test
// supplies an equivalent class; inside the Deno task runner the real global is
// read-only and already provides the class.
const existingDeno = (globalThis as DenoKvGlobal).Deno;

if (!existingDeno) {
    (globalThis as { Deno?: unknown }).Deno = { KvU64 };
}

const KvU64Value = ((globalThis as DenoKvGlobal).Deno?.KvU64 ??
    KvU64) as U64Constructor;

type StoredEntry = {
    key: Deno.KvKey;
    value: unknown;
};

type Operation =
    | { type: "sum"; key: Deno.KvKey; value: bigint }
    | { type: "set"; key: Deno.KvKey; value: unknown }
    | { type: "delete"; key: Deno.KvKey };

function serializeKey(key: Deno.KvKey): string {
    return JSON.stringify(key, (_key, value) =>
        typeof value === "bigint" ? `${value}n` : value
    );
}

function hasPrefix(prefix: Deno.KvKey, key: Deno.KvKey): boolean {
    return prefix.every((part, index) => part === key[index]);
}

class FakeAtomicOperation implements Deno.AtomicOperation {
    private readonly operations: Operation[] = [];

    constructor(private readonly kv: FakeKv) {}

    sum(key: Deno.KvKey, value: bigint): Deno.AtomicOperation {
        this.operations.push({ type: "sum", key, value });
        return this;
    }

    set(key: Deno.KvKey, value: unknown): Deno.AtomicOperation {
        this.operations.push({ type: "set", key, value });
        return this;
    }

    delete(key: Deno.KvKey): Deno.AtomicOperation {
        this.operations.push({ type: "delete", key });
        return this;
    }

    async commit(): Promise<{ ok: boolean }> {
        for (const operation of this.operations) {
            const entryKey = serializeKey(operation.key);

            if (operation.type === "delete") {
                this.kv.entries.delete(entryKey);
                continue;
            }

            if (operation.type === "set") {
                this.kv.entries.set(entryKey, {
                    key: operation.key,
                    value: operation.value,
                });
                continue;
            }

            const current = this.kv.entries.get(entryKey)?.value;
            const currentValue = current instanceof KvU64Value
                ? current.value
                : 0n;
            this.kv.entries.set(entryKey, {
                key: operation.key,
                value: new KvU64Value(currentValue + operation.value),
            });
        }

        this.operations.length = 0;
        return { ok: true };
    }
}

class FakeKv implements Deno.Kv {
    readonly entries = new Map<string, StoredEntry>();

    async get<T = unknown>(key: Deno.KvKey): Promise<Deno.KvEntryMaybe<T>> {
        const entry = this.entries.get(serializeKey(key));

        return {
            key,
            value: (entry?.value ?? null) as T | null,
            versionstamp: entry ? "1" : null,
        };
    }

    async getMany<T = unknown>(
        keys: readonly Deno.KvKey[],
    ): Promise<Array<Deno.KvEntryMaybe<T>>> {
        return Promise.all(keys.map((key) => this.get<T>(key)));
    }

    async set(
        key: Deno.KvKey,
        value: unknown,
    ): Promise<{ ok: boolean }> {
        this.entries.set(serializeKey(key), { key, value });
        return { ok: true };
    }

    async delete(key: Deno.KvKey): Promise<void> {
        this.entries.delete(serializeKey(key));
    }

    async *list<T = unknown>(
        selector: { prefix: Deno.KvKey },
    ): AsyncIterableIterator<Deno.KvEntry<T>> {
        for (const entry of this.entries.values()) {
            if (!hasPrefix(selector.prefix, entry.key)) {
                continue;
            }

            yield {
                key: entry.key,
                value: entry.value as T,
                versionstamp: "1",
            };
        }
    }

    atomic(): Deno.AtomicOperation {
        return new FakeAtomicOperation(this);
    }

    close(): void {
        this.entries.clear();
    }
}

describe("Deno KV runtime adapter", () => {
    it("round-trips U64 counters through the shared bigint contract", async () => {
        const kv = new FakeKv();
        const store = new DenoKvStore(kv);
        const key = ["inferences", "adapter-test"] as const;

        try {
            await store.atomic().sum(key, 1n).commit();
            expect((await store.get<bigint>(key)).value).toBe(1n);

            await store.set(key, 0n);
            await store.atomic().sum(key, 3n).commit();

            expect((await store.get<bigint>(key)).value).toBe(3n);
            expect((await store.getMany<bigint>([key]))[0].value).toBe(3n);

            const values: bigint[] = [];
            for await (
                const entry of store.list<bigint>({ prefix: ["inferences"] })
            ) {
                values.push(entry.value);
            }
            expect(values).toEqual([3n]);
        } finally {
            kv.close();
        }
    });
});
