import {
    Pool,
    type PoolClient,
    type QueryResult as PgQueryResult,
} from "pg";
import type {
    DatabaseClient,
    DatabaseTransaction,
    QueryObjectOptions,
    QueryResult,
} from "./contracts.ts";

function normalizeOptions(
    options: QueryObjectOptions | string,
    args?: unknown[],
): QueryObjectOptions {
    return typeof options === "string" ? { text: options, args } : options;
}

export function toCamelCaseRow(
    row: Record<string, unknown>,
): Record<string, unknown> {
    const camelCaseRow: Record<string, unknown> = {};

    for (const [key, value] of Object.entries(row)) {
        camelCaseRow[key.replace(/_([a-z0-9])/g, (_, character: string) =>
            character.toUpperCase()
        )] = value;
    }

    return camelCaseRow;
}

function toQueryResult<T>(
    result: PgQueryResult<Record<string, unknown>>,
    camelCase?: boolean,
): QueryResult<T> {
    const rows = camelCase
        ? result.rows.map(toCamelCaseRow)
        : result.rows;

    return {
        rows: rows as T[],
        rowCount: result.rowCount ?? 0,
    };
}

export class PgDatabaseClient implements DatabaseClient {
    private readonly pool: Pool;

    constructor(connectionString: string, options?: { max?: number }) {
        this.pool = new Pool({
            connectionString,
            max: options?.max ?? 5,
            idleTimeoutMillis: 10_000,
            connectionTimeoutMillis: 10_000,
        });
    }

    async connect(): Promise<void> {
        // The pg Pool connects lazily. Keeping this a no-op avoids an extra
        // round trip during isolate startup; queries will surface failures.
    }

    async queryObject<T>(
        options: QueryObjectOptions | string,
        args?: unknown[],
    ): Promise<QueryResult<T>> {
        const query = normalizeOptions(options, args);
        const result = await this.pool.query(
            query.text,
            (query.args ?? []) as unknown[],
        );

        return toQueryResult<T>(
            result as PgQueryResult<Record<string, unknown>>,
            query.camelCase,
        );
    }

    createTransaction(name: string): DatabaseTransaction {
        return new PgTransaction(this.pool, name);
    }

    async end(): Promise<void> {
        await this.pool.end();
    }
}

class PgTransaction implements DatabaseTransaction {
    private client: PoolClient | undefined;
    private finished = false;

    constructor(
        private readonly pool: Pool,
        private readonly name: string,
    ) {}

    async begin(): Promise<void> {
        if (this.client) {
            throw new Error(`Transaction '${this.name}' is already active`);
        }

        const client = await this.pool.connect();
        this.client = client;

        try {
            await client.query("BEGIN");
        } catch (error) {
            client.release();
            this.client = undefined;
            throw error;
        }
    }

    async queryObject<T>(
        options: QueryObjectOptions | string,
        args?: unknown[],
    ): Promise<QueryResult<T>> {
        const client = this.requireClient();
        const query = normalizeOptions(options, args);

        try {
            const result = await client.query(
                query.text,
                (query.args ?? []) as unknown[],
            );

            return toQueryResult<T>(
                result as PgQueryResult<Record<string, unknown>>,
                query.camelCase,
            );
        } catch (error) {
            await this.rollback().catch(() => undefined);
            throw error;
        }
    }

    async commit(): Promise<void> {
        const client = this.client;

        if (!client || this.finished) {
            return;
        }

        this.finished = true;

        try {
            await client.query("COMMIT");
        } finally {
            this.client = undefined;
            client.release();
        }
    }

    async rollback(): Promise<void> {
        const client = this.client;

        if (!client || this.finished) {
            return;
        }

        this.finished = true;

        try {
            await client.query("ROLLBACK");
        } finally {
            this.client = undefined;
            client.release();
        }
    }

    private requireClient(): PoolClient {
        if (!this.client) {
            throw new Error(`Transaction '${this.name}' is not active`);
        }

        return this.client;
    }
}
