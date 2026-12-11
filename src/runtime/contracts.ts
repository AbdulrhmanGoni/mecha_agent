/**
 * Runtime contracts shared by the Cloudflare Worker and the Node test harness.
 *
 * The application code depends on these interfaces instead of concrete client
 * implementations, which keeps the services testable outside the Worker.
 */

import type Stripe from "stripe";

export type QueryObjectOptions = {
    text: string;
    args?: unknown[];
    camelCase?: boolean;
};

export type QueryResult<T> = {
    rows: T[];
    rowCount: number;
};

export interface DatabaseTransaction {
    begin(): Promise<void>;
    queryObject<T>(options: QueryObjectOptions | string, args?: unknown[]): Promise<QueryResult<T>>;
    commit(): Promise<void>;
    rollback(): Promise<void>;
}

export interface DatabaseClient {
    connect(): Promise<void>;
    queryObject<T>(options: QueryObjectOptions | string, args?: unknown[]): Promise<QueryResult<T>>;
    createTransaction(name: string): DatabaseTransaction;
    end?(): Promise<void>;
}

export interface MailsSender {
    send(options: SendMailOptions): Promise<boolean>;
}

export interface PaymentGatewayClient {
    getCustomerId(userEmail: string): Promise<string>;
    createSubscriptionSession(
        customerId: string,
        plan: Plan,
    ): Promise<{ url: string | null }>;
    updateSubscriptionCancelationAtEnd(
        subscriptionId: string,
        value: boolean,
    ): Promise<boolean>;
    verifyWebhookSigning(body: string, signature: string): Promise<Stripe.Event>;
    verifyCheckoutSession(sessionId: string): Promise<boolean>;
    syncCustomerSubscription(
        customerId: string,
    ): Promise<CustomerSubscription | { status: "none" }>;
    processEvent(
        event: Stripe.Event,
    ): Promise<CustomerSubscription | { status: "none" } | undefined>;
}
