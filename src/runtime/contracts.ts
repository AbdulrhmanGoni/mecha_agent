/**
 * Runtime contracts shared by the Deno entrypoint and the Cloudflare Worker.
 *
 * The application code depends on these interfaces instead of runtime-specific
 * APIs (`Deno.Kv`, `deno.land/x/postgres`, ...), which lets each runtime supply
 * its own adapter.
 */

export type KVKey = readonly (string | number | boolean | bigint)[];

export type KVEntry<T> = {
    key: KVKey;
    value: T | null;
};

export type KVListEntry<T> = {
    key: KVKey;
    value: T;
};

export type KVSetOptions = {
    expireIn?: number;
};

export interface KVAtomic {
    sum(key: KVKey, value: bigint): KVAtomic;
    set(key: KVKey, value: unknown, options?: KVSetOptions): KVAtomic;
    delete(key: KVKey): KVAtomic;
    commit(): Promise<{ ok: boolean }>;
}

export interface KVStore {
    get<T>(key: KVKey): Promise<KVEntry<T>>;
    getMany<T>(keys: readonly KVKey[]): Promise<KVEntry<T>[]>;
    set(key: KVKey, value: unknown, options?: KVSetOptions): Promise<void>;
    delete(key: KVKey): Promise<void>;
    list<T>(options: { prefix: KVKey }): AsyncIterable<KVListEntry<T>>;
    atomic(): KVAtomic;
}

export type QueryObjectOptions = {
    text: string;
    args?: unknown[];
    camelCase?: boolean;
};

export type QueryResult<T> = {
    rows: T[];
    rowCount: number;
};

export interface DatabaseTransaction {
    begin(): Promise<void>;
    queryObject<T>(options: QueryObjectOptions | string, args?: unknown[]): Promise<QueryResult<T>>;
    commit(): Promise<void>;
    rollback(): Promise<void>;
}

export interface DatabaseClient {
    connect(): Promise<void>;
    queryObject<T>(options: QueryObjectOptions | string, args?: unknown[]): Promise<QueryResult<T>>;
    createTransaction(name: string): DatabaseTransaction;
    end?(): Promise<void>;
}

export interface MailsSender {
    send(options: SendMailOptions): Promise<boolean>;
}
