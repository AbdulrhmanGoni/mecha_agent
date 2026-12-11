import { describe, expect, it } from "vitest";
import { collectFieldNames } from "../../src/helpers/globalErrorsHandler.ts";

describe("error reporting redaction", () => {
    it("reports field names without request values", () => {
        const fieldNames = collectFieldNames({
            email: "user@example.com",
            password: "super-secret-password",
            profile: {
                displayName: "User Name",
                otp: "123456",
            },
            tags: ["private-value"],
        });

        expect(fieldNames).toEqual([
            "email",
            "password",
            "profile",
            "profile.displayName",
            "profile.otp",
            "tags",
        ]);
        expect(JSON.stringify(fieldNames)).not.toContain("super-secret-password");
        expect(JSON.stringify(fieldNames)).not.toContain("user@example.com");
        expect(JSON.stringify(fieldNames)).not.toContain("123456");
    });
});
