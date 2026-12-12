import {
    Client,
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
    private readonly client: Client;
    private connectPromise?: Promise<void>;
    private connected = false;

    constructor(connectionString: string) {
        this.client = new Client({
            connectionString,
            connectionTimeoutMillis: 10_000,
        });
    }

    /**
     * Opens the connection on demand. The Worker keeps one client per request
     * but only pays for the connection when the first query (or transaction)
     * actually runs, so 404s, CORS preflights and Redis-only routes don't
     * touch Hyperdrive.
     */
    async connect(): Promise<void> {
        if (this.connected) {
            return;
        }

        this.connectPromise ??= this.client.connect()
            .then(() => {
                this.connected = true;
            })
            .catch((error) => {
                this.connectPromise = undefined;
                throw error;
            });

        await this.connectPromise;
    }

    async queryObject<T>(
        options: QueryObjectOptions | string,
        args?: unknown[],
    ): Promise<QueryResult<T>> {
        await this.connect();

        const query = normalizeOptions(options, args);
        const result = await this.client.query(
            query.text,
            (query.args ?? []) as unknown[],
        );

        return toQueryResult<T>(
            result as PgQueryResult<Record<string, unknown>>,
            query.camelCase,
        );
    }

    createTransaction(name: string): DatabaseTransaction {
        return new PgTransaction(this.client, () => this.connect(), name);
    }

    async end(): Promise<void> {
        await this.connectPromise?.catch(() => undefined);
        if (!this.connected) {
            return;
        }

        this.connected = false;
        await this.client.end();
    }
}

class PgTransaction implements DatabaseTransaction {
    private active = false;
    private finished = false;

    constructor(
        private readonly client: Client,
        private readonly ensureConnected: () => Promise<void>,
        private readonly name: string,
    ) {}

    async begin(): Promise<void> {
        if (this.active || this.finished) {
            throw new Error(`Transaction '${this.name}' cannot be started`);
        }

        await this.ensureConnected();
        await this.client.query("BEGIN");
        this.active = true;
    }

    async queryObject<T>(
        options: QueryObjectOptions | string,
        args?: unknown[],
    ): Promise<QueryResult<T>> {
        this.requireActive();
        const query = normalizeOptions(options, args);

        try {
            const result = await this.client.query(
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
        if (!this.active || this.finished) {
            return;
        }

        this.finished = true;

        try {
            await this.client.query("COMMIT");
        } finally {
            this.active = false;
        }
    }

    async rollback(): Promise<void> {
        if (!this.active || this.finished) {
            return;
        }

        this.finished = true;

        try {
            await this.client.query("ROLLBACK");
        } finally {
            this.active = false;
        }
    }

    private requireActive(): void {
        if (!this.active || this.finished) {
            throw new Error(`Transaction '${this.name}' is not active`);
        }
    }
}
