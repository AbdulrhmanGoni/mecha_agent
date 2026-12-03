import { MockPaymentGatewayClient } from "./MockPaymentGatewayClient.ts";
import type { KVStore } from "../runtime/contracts.ts";
import type Stripe from "stripe";

/**
 * Disabled temporarily
 */
export function bootstrapPaymentGatewayClient(kvStoreClient: KVStore) {
    return new MockPaymentGatewayClient({} as Stripe, kvStoreClient);

    // if (parsedEnvVariables.ENVIRONMENT == "testing") {
    //     return new MockPaymentGatewayClient({} as Stripe, kvStoreClient);
    // } else {
    //     if (!parsedEnvVariables.STRIPE_SECRET_KEY) {
    //         throw new Error("'STRIPE_SECRET_KEY' environment variable is missing");
    //     }
    //     const stripe = new Stripe(parsedEnvVariables.STRIPE_SECRET_KEY, {
    //         apiVersion: "2025-03-31.basil",
    //     });
    //     return new StripePaymentGatewayClient(stripe, kvStoreClient);
    // }
};
