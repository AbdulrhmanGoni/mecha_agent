import { Client as PostgresClient } from "deno.land/x/postgres";
import type {
    DatabaseClient,
    DatabaseTransaction,
    QueryObjectOptions,
    QueryResult,
} from "./contracts.ts";

type DenoPostgresConfig = {
    user: string;
    password: string;
    hostname: string;
    port?: number;
    database: string;
};

type DenoTransaction = ReturnType<PostgresClient["createTransaction"]>;

function normalizeOptions(
    options: QueryObjectOptions | string,
    args?: unknown[],
): QueryObjectOptions {
    return typeof options === "string" ? { text: options, args } : options;
}

export class DenoDatabaseClient implements DatabaseClient {
    private readonly client: PostgresClient;

    constructor(config: DenoPostgresConfig) {
        this.client = new PostgresClient(config);
    }

    async connect(): Promise<void> {
        await this.client.connect();
    }

    async queryObject<T>(
        options: QueryObjectOptions | string,
        args?: unknown[],
    ): Promise<QueryResult<T>> {
        const query = normalizeOptions(options, args);
        const result = typeof options === "string"
            ? await this.client.queryObject<T>(options, args)
            : await this.client.queryObject<T>(query);

        return {
            rows: result.rows,
            rowCount: result.rowCount ?? 0,
        };
    }

    createTransaction(name: string): DatabaseTransaction {
        return new DenoDatabaseTransaction(this.client.createTransaction(name));
    }

    async end(): Promise<void> {
        await this.client.end();
    }
}

class DenoDatabaseTransaction implements DatabaseTransaction {
    constructor(private readonly transaction: DenoTransaction) {}

    async begin(): Promise<void> {
        await this.transaction.begin();
    }

    async queryObject<T>(
        options: QueryObjectOptions | string,
        args?: unknown[],
    ): Promise<QueryResult<T>> {
        const query = normalizeOptions(options, args);
        const result = typeof options === "string"
            ? await this.transaction.queryObject<T>(options, args)
            : await this.transaction.queryObject<T>(query);

        return {
            rows: result.rows,
            rowCount: result.rowCount ?? 0,
        };
    }

    async commit(): Promise<void> {
        await this.transaction.commit();
    }

    async rollback(): Promise<void> {
        await this.transaction.rollback();
    }
}
