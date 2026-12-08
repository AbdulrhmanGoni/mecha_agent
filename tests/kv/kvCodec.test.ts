import { describe, expect, it } from "vitest";
import {
    decodeKey,
    decodeValue,
    encodeKey,
    encodePrefix,
    encodeValue,
} from "../../src/runtime/kvCodec.ts";

describe("KV key codec", () => {
    it("round-trips structured keys", () => {
        const key = ["stripe", "customers", "user+tag@example.com"] as const;

        expect(decodeKey(encodeKey(key))).toEqual(key);
    });

    it("keeps prefix segments unambiguous", () => {
        expect(encodePrefix(["inferences"])).toBe(
            String.raw`kv:\["inferences",`,
        );
        expect(encodePrefix(["inferences-old"])).not.toBe(
            encodePrefix(["inferences"]),
        );
    });

    it("escapes Redis glob metacharacters in prefixes", () => {
        expect(encodePrefix(["a*b?c[d]e\\f"])).toBe(
            String.raw`kv:\["a\*b\?c\[d\]e\\\\f",`,
        );
    });
});

describe("KV value codec", () => {
    it("round-trips JSON values", () => {
        const value = {
            name: "Mecha Agent",
            count: 3,
            flags: [true, false],
            nested: { big: 9007199254740991n },
        };

        expect(decodeValue(encodeValue(value))).toEqual(value);
    });

    it("round-trips bigint counters as plain Redis integers", () => {
        expect(encodeValue(42n)).toBe("42");
        expect(decodeValue("42")).toBe(42n);
        expect(decodeValue("-7")).toBe(-7n);
    });

    it("distinguishes a JSON string from a counter", () => {
        expect(decodeValue(encodeValue("42"))).toBe("42");
        expect(decodeValue("42")).toBe(42n);
    });

    it("returns null for missing values", () => {
        expect(decodeValue(null)).toBeNull();
        expect(decodeValue(undefined)).toBeNull();
    });

    it("round-trips undefined as null", () => {
        expect(decodeValue(encodeValue(undefined))).toBeNull();
    });
});
