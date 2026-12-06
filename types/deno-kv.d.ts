/**
 * Minimal Deno KV declarations for the Node unit test that exercises the
 * legacy `DenoKvStore` adapter with an in-memory fake. The real Deno runtime
 * provides these globals; this file only exists so the adapter can be
 * type-checked in the Node/Vitest project.
 */
declare namespace Deno {
    type KvKeyPart = string | number | boolean | bigint;
    type KvKey = readonly KvKeyPart[];

    class KvU64 {
        readonly value: bigint;
        constructor(value: bigint);
    }

    interface KvEntryMaybe<T> {
        key: KvKey;
        value: T | null;
        versionstamp: string | null;
    }

    interface KvEntry<T> {
        key: KvKey;
        value: T;
        versionstamp: string;
    }

    interface AtomicOperation {
        sum(key: KvKey, value: bigint): AtomicOperation;
        set(
            key: KvKey,
            value: unknown,
            options?: { expireIn?: number },
        ): AtomicOperation;
        delete(key: KvKey): AtomicOperation;
        commit(): Promise<{ ok: boolean }>;
    }

    interface Kv {
        get<T = unknown>(key: KvKey): Promise<KvEntryMaybe<T>>;
        getMany<T = unknown>(
            keys: readonly KvKey[],
        ): Promise<Array<KvEntryMaybe<T>>>;
        set(
            key: KvKey,
            value: unknown,
            options?: { expireIn?: number },
        ): Promise<{ ok: boolean }>;
        delete(key: KvKey): Promise<void>;
        list<T = unknown>(
            selector: { prefix: KvKey },
        ): AsyncIterableIterator<KvEntry<T>>;
        atomic(): AtomicOperation;
        close(): void;
    }
}
