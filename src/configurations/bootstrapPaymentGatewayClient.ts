import { MockPaymentGatewayClient } from "./MockPaymentGatewayClient.ts";

/**
 * Subscriptions are temporarily disabled, so the Worker always uses the mock.
 * Re-enable the Stripe branch (see git history) before launching subscriptions.
 */
export function bootstrapPaymentGatewayClient() {
    return new MockPaymentGatewayClient();
}
