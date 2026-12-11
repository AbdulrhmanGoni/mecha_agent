import type Stripe from "stripe";
import type { PaymentGatewayClient } from "../runtime/contracts.ts";

export class MockPaymentGatewayClient implements PaymentGatewayClient {
    getCustomerId(_userEmail: string) {
        return Promise.resolve("Customer Id");
    }

    updateSubscriptionCancelationAtEnd(
        _subscriptionId: string,
        _value: boolean,
    ) {
        return Promise.resolve(true);
    }

    verifyCheckoutSession(_sessionId: string) {
        return Promise.resolve(true);
    }

    syncCustomerSubscription(_customerId: string) {
        return Promise.resolve({ status: "none" as const });
    }

    processEvent(_event: Stripe.Event) {
        return Promise.resolve({ status: "none" as const });
    }

    createSubscriptionSession(_customerId: string, _plan: Plan) {
        return Promise.resolve({
            url: "http://localhost/checkout",
        });
    }

    verifyWebhookSigning(_body: string, _signature: string) {
        return Promise.resolve({} as Stripe.Event);
    }
}
