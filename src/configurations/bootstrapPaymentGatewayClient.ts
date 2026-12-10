import type { Redis } from "@upstash/redis";
import { MockPaymentGatewayClient } from "./MockPaymentGatewayClient.ts";
import type Stripe from "stripe";

/**
 * Disabled temporarily
 */
export function bootstrapPaymentGatewayClient(redis: Redis) {
    return new MockPaymentGatewayClient({} as Stripe, redis);

    // if (parsedEnvVariables.ENVIRONMENT == "testing") {
    //     return new MockPaymentGatewayClient({} as Stripe, redis);
    // } else {
    //     if (!parsedEnvVariables.STRIPE_SECRET_KEY) {
    //         throw new Error("'STRIPE_SECRET_KEY' environment variable is missing");
    //     }
    //     const stripe = new Stripe(parsedEnvVariables.STRIPE_SECRET_KEY, {
    //         apiVersion: "2025-03-31.basil",
    //     });
    //     return new StripePaymentGatewayClient(stripe, redis);
    // }
};
