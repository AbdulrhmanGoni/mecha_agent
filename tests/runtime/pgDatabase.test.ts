import { describe, expect, it, vi } from "vitest";
import { PgDatabaseClient, toCamelCaseRow } from "../../src/runtime/pgDatabase.ts";

// SQL that behaves like a healthy connection without touching a real server.
const fakeConnection = () => ({
    connect: vi.fn(async () => undefined),
    query: vi.fn(async () => ({ rows: [], rowCount: 0 })),
    end: vi.fn(async () => undefined),
});

describe("pg row mapping", () => {
    it("maps snake_case columns to camelCase", () => {
        expect(
            toCamelCaseRow({
                user_email: "user@example.com",
                last_sign_in: "2026-01-01T00:00:00.000Z",
                api_keys_count: 2,
            }),
        ).toEqual({
            userEmail: "user@example.com",
            lastSignIn: "2026-01-01T00:00:00.000Z",
            apiKeysCount: 2,
        });
    });

    it("leaves already camelCase columns untouched", () => {
        expect(toCamelCaseRow({ email: "user@example.com" })).toEqual({
            email: "user@example.com",
        });
    });
});

describe("lazy Postgres connections", () => {
    it("does not connect until the first query", async () => {
        const connection = fakeConnection();
        const database = new PgDatabaseClient("postgres://localhost:5432/db");
        (database as unknown as { client: typeof connection }).client = connection;

        await database.end();
        expect(connection.connect).not.toHaveBeenCalled();

        await database.queryObject("SELECT 1");
        expect(connection.connect).toHaveBeenCalledOnce();

        await database.queryObject("SELECT 1");
        expect(connection.connect).toHaveBeenCalledOnce();
    });

    it("connects before starting a transaction", async () => {
        const connection = fakeConnection();
        const database = new PgDatabaseClient("postgres://localhost:5432/db");
        (database as unknown as { client: typeof connection }).client = connection;

        await database.createTransaction("test").begin();

        expect(connection.connect).toHaveBeenCalledOnce();
        expect(connection.query).toHaveBeenCalledWith("BEGIN");
    });
});
