import type { KVKey } from "./contracts.ts";

const KEY_PREFIX = "kv:";
const JSON_VALUE_PREFIX = "j:";
const INTEGER_VALUE_PATTERN = /^-?\d+$/;

/**
 * Encodes a structured KV key into a Redis-safe string.
 * JSON keeps the segments unambiguous (including paths and e-mail addresses).
 */
export function encodeKey(key: KVKey): string {
    return `${KEY_PREFIX}${JSON.stringify(key)}`;
}

export function decodeKey(encoded: string): KVKey {
    return JSON.parse(encoded.slice(KEY_PREFIX.length)) as KVKey;
}

/**
 * Escapes Redis glob metacharacters so a literal key prefix is matched as-is.
 * JSON prefixes contain `[` and `]`, which Redis would otherwise interpret as
 * a character class.
 */
function escapeGlob(value: string): string {
    return value.replace(/[*?[\]\\]/g, (character) => `\\${character}`);
}

/**
 * Builds a Redis MATCH pattern for a structured KV prefix.
 *
 * `["inferences"]` becomes `kv:\["inferences",*`, so it matches
 * `kv:["inferences","user@example.com"]` but not `kv:["inferences-old",...]`.
 */
export function encodePrefix(prefix: KVKey): string {
    if (prefix.length === 0) {
        return KEY_PREFIX;
    }

    const encoded = JSON.stringify(prefix);
    return `${KEY_PREFIX}${escapeGlob(encoded.slice(0, -1) + ",")}`;
}

/**
 * Values are JSON encoded with a small marker so a plain Redis integer
 * (written by INCRBY) can be distinguished from a JSON string.
 *
 * Big integers are stored as plain decimal strings because they are used as
 * Redis counters and must remain compatible with INCRBY.
 */
export function encodeValue(value: unknown): string {
    if (typeof value === "bigint") {
        return value.toString();
    }

    if (value === undefined) {
        return `${JSON_VALUE_PREFIX}null`;
    }

    return `${JSON_VALUE_PREFIX}${JSON.stringify(value, (_key, nestedValue) => {
        if (typeof nestedValue === "bigint") {
            return { __bigint: nestedValue.toString() };
        }

        return nestedValue;
    })}`;
}

export function decodeValue<T>(raw: string | null | undefined): T | null {
    if (raw === null || raw === undefined) {
        return null;
    }

    if (raw.startsWith(JSON_VALUE_PREFIX)) {
        return JSON.parse(
            raw.slice(JSON_VALUE_PREFIX.length),
            (_key, nestedValue) => {
                if (
                    nestedValue &&
                    typeof nestedValue === "object" &&
                    "__bigint" in nestedValue
                ) {
                    return BigInt(nestedValue.__bigint as string);
                }

                return nestedValue;
            },
        ) as T;
    }

    // Counters written by Redis INCRBY (and bigint values written by set()).
    if (INTEGER_VALUE_PATTERN.test(raw)) {
        return BigInt(raw) as T;
    }

    return raw as T;
}
