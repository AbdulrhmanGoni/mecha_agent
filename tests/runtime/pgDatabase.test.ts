import { describe, expect, it } from "vitest";
import { toCamelCaseRow } from "../../src/runtime/pgDatabase.ts";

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
