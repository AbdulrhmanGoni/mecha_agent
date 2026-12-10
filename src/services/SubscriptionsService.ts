import type { Redis } from "@upstash/redis";
import { StripePaymentGatewayClient } from "../configurations/stripePaymentGatewayClient.ts";
import type Stripe from "stripe";
import { stripeCustomerKey, stripeSubscriptionKey } from "../runtime/kvKeys.ts";

export class SubscriptionsService {
    constructor(
        private stripePaymentGatewayClient: StripePaymentGatewayClient,
        private redis: Redis,
    ) { }

    async createSubscriptionSession(userEmail: string, plan: Plan) {
        const stripeCustomerId = await this.stripePaymentGatewayClient.getCustomerId(userEmail);
        const session = await this.stripePaymentGatewayClient.createSubscriptionSession(
            stripeCustomerId,
            plan,
        )

        return {
            success: true,
            session,
            samePlan: false,
        }
    }

    async onCheckoutSuccess(userEmail: string, sessionId: string) {
        if (await this.stripePaymentGatewayClient.verifyCheckoutSession(sessionId)) {
            const customerId = await this.redis.get<string>(stripeCustomerKey(userEmail));
            if (customerId) {
                await this.stripePaymentGatewayClient.syncCustomerSubscription(customerId);
            }
            return true
        }
        return false
    }

    async getUserSubscriptionData(userEmail: string) {
        const customerId = await this.redis.get<string>(stripeCustomerKey(userEmail))
        if (customerId) {
            const subscription = await this.redis.get<CustomerSubscription>(stripeSubscriptionKey(customerId))
            if (subscription && subscription.status != "none") {
                return subscription
            }
        }
        return null
    }

    async deactivateSubscription(userEmail: string) {
        const subscription = await this.getUserSubscriptionData(userEmail)
        if (subscription) {
            return await this.stripePaymentGatewayClient.updateSubscriptionCancelationAtEnd(
                subscription.subscriptionId!, true
            );
        }
        return false
    }

    async activateSubscription(userEmail: string) {
        const subscription = await this.getUserSubscriptionData(userEmail)
        if (subscription) {
            return await this.stripePaymentGatewayClient.updateSubscriptionCancelationAtEnd(
                subscription.subscriptionId!, false
            );
        }
        return false
    }

    verifyWebhookSigning(body: string, signature: string) {
        return this.stripePaymentGatewayClient.verifyWebhookSigning(body, signature)
    }

    stripeWebhookEventProcessing(event: Stripe.Event) {
        return this.stripePaymentGatewayClient.processEvent(event)
    }
}
