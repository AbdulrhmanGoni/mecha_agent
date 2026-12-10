const KEY_PREFIX = "kv:";

export function otpKey(email: string): string {
    return `${KEY_PREFIX}otp:${email}`;
}

export function verifiedEmailKey(
    email: string,
    purpose: ValidationPurpose,
): string {
    return `${KEY_PREFIX}verified-email:${purpose}:${email}`;
}

export function loginTriesKey(email: string): string {
    return `${KEY_PREFIX}login-tries:${email}`;
}

/**
 * Each user's inference counters are stored as a hash whose fields are UTC
 * dates, for example `kv:inferences:user@example.com` maps `2026-12-09` to
 * the number of inferences made that day.
 */
export function inferenceKey(email: string): string {
    return `${KEY_PREFIX}inferences:${email}`;
}

export function stripeCustomerKey(email: string): string {
    return `${KEY_PREFIX}stripe:customer:${email}`;
}

export function stripeSubscriptionKey(customerId: string): string {
    return `${KEY_PREFIX}stripe:subscription:${customerId}`;
}

export function publishedAgentOwnerKey(agentId: string): string {
    return `${KEY_PREFIX}published-agent-owner:${agentId}`;
}
