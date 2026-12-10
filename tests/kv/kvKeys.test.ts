import { describe, expect, it } from "vitest";
import {
    inferenceKey,
    loginTriesKey,
    otpKey,
    publishedAgentOwnerKey,
    stripeCustomerKey,
    stripeSubscriptionKey,
    verifiedEmailKey,
} from "../../src/runtime/kvKeys.ts";

describe("KV key builders", () => {
    it("builds stable namespaced keys for every record type", () => {
        expect(otpKey("user@example.com")).toBe("kv:otp:user@example.com");
        expect(verifiedEmailKey("user@example.com", "sign-up"))
            .toBe("kv:verified-email:sign-up:user@example.com");
        expect(loginTriesKey("user@example.com"))
            .toBe("kv:login-tries:user@example.com");
        expect(inferenceKey("user@example.com"))
            .toBe("kv:inferences:user@example.com");
        expect(stripeCustomerKey("user@example.com"))
            .toBe("kv:stripe:customer:user@example.com");
        expect(stripeSubscriptionKey("cus_123"))
            .toBe("kv:stripe:subscription:cus_123");
        expect(publishedAgentOwnerKey("agent-123"))
            .toBe("kv:published-agent-owner:agent-123");
    });

    it("keeps e-mail addresses with special characters intact", () => {
        const email = "user*?[x]@example.com";

        expect(otpKey(email)).toBe(`kv:otp:${email}`);
        expect(loginTriesKey(email)).toBe(`kv:login-tries:${email}`);
        expect(inferenceKey(email)).toBe(`kv:inferences:${email}`);
    });
});
