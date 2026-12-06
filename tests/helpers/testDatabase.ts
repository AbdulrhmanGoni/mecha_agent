import { Client, type QueryResult as PgQueryResult } from "pg";

export type TestQueryOptions = {
    text: string;
    args?: unknown[];
    camelCase?: boolean;
};

export type TestQueryResult<T> = {
    rows: T[];
    rowCount: number;
};

const defaultDatabaseUrl =
    "postgres://testing-username:testing-password@127.0.0.1:10002/testing_mecha_agent?sslmode=disable";

function toCamelCaseRow(row: Record<string, unknown>) {
    const camelCaseRow: Record<string, unknown> = {};

    for (const [key, value] of Object.entries(row)) {
        camelCaseRow[key.replace(/_([a-z0-9])/g, (_, character: string) =>
            character.toUpperCase()
        )] = value;
    }

    return camelCaseRow;
}

/**
 * Small `pg` client used by the Node e2e tests for seeding and assertions.
 *
 * It mirrors the subset of `deno.land/x/postgres` that the tests used:
 * tagged templates, an options object with optional camelCase mapping, and
 * `queryObject(text, args)`.
 */
export class TestDatabase {
    private readonly client: Client;
    private connectPromise?: Promise<void>;
    private connected = false;

    constructor(
        connectionString = process.env.DATABASE_URL ?? defaultDatabaseUrl,
    ) {
        this.client = new Client({
            connectionString,
            connectionTimeoutMillis: 10_000,
        });
    }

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

    async end(): Promise<void> {
        await this.connectPromise?.catch(() => undefined);

        if (!this.connected) {
            return;
        }

        this.connected = false;
        await this.client.end();
    }

    queryObject<T>(
        strings: TemplateStringsArray,
        ...values: unknown[]
    ): Promise<TestQueryResult<T>>;
    queryObject<T>(options: TestQueryOptions): Promise<TestQueryResult<T>>;
    queryObject<T>(text: string, args?: unknown[]): Promise<TestQueryResult<T>>;
    queryObject<T>(
        options: TestQueryOptions | string | TemplateStringsArray,
        ...valuesOrArgs: unknown[]
    ): Promise<TestQueryResult<T>> {
        if (Array.isArray(options)) {
            let text = "";

            for (let index = 0; index < options.length; index++) {
                text += options[index];

                if (index < valuesOrArgs.length) {
                    text += `$${index + 1}`;
                }
            }

            return this.execute<T>(text, valuesOrArgs);
        }

        if (typeof options === "string") {
            const [args] = valuesOrArgs;
            return this.execute<T>(
                options,
                Array.isArray(args) ? args : args === undefined ? [] : [args],
            );
        }

        const queryOptions = options as TestQueryOptions;

        return this.execute<T>(
            queryOptions.text,
            queryOptions.args ?? [],
            queryOptions.camelCase,
        );
    }

    private async execute<T>(
        text: string,
        args: unknown[] = [],
        camelCase = false,
    ): Promise<TestQueryResult<T>> {
        await this.connect();

        const result = await this.client.query(text, args as unknown[]) as
            PgQueryResult<Record<string, unknown>>;
        const rows = camelCase
            ? result.rows.map((row) => toCamelCaseRow(row))
            : result.rows;

        return {
            rows: rows as T[],
            rowCount: result.rowCount ?? 0,
        };
    }
}

export function createTestDatabase(connectionString?: string) {
    return new TestDatabase(connectionString);
}
