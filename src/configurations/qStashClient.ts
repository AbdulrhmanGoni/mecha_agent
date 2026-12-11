import { Client, Receiver } from "@upstash/qstash";
import parsedEnvVariables from "./parseEnvironmentVariables.ts";

export type QStashClientConfig = {
    url?: string;
    token?: string;
    currentSigningKey?: string;
    nextSigningKey?: string;
    serverUrl?: string;
};

export class QStashClient {
    private readonly client?: Client;
    private readonly receiver?: Receiver;
    private readonly serverUrl: string;

    public readonly configured: boolean;

    constructor(config: QStashClientConfig = {}) {
        const url = config.url ?? parsedEnvVariables.QSTASH_URL;
        const token = config.token ?? parsedEnvVariables.QSTASH_TOKEN;

        this.serverUrl = config.serverUrl ?? parsedEnvVariables.SERVER_URL;
        this.configured = Boolean(url && token);

        if (this.configured) {
            this.client = new Client({ baseUrl: url, token });
            this.receiver = new Receiver({
                currentSigningKey: config.currentSigningKey ??
                    parsedEnvVariables.QSTASH_CURRENT_SIGNING_KEY,
                nextSigningKey: config.nextSigningKey ??
                    parsedEnvVariables.QSTASH_NEXT_SIGNING_KEY,
            });
        }
    }

    async enqueue(
        channel: string,
        message: unknown,
        options?: { delay?: number },
    ): Promise<boolean> {
        if (!this.client) {
            console.warn(
                `QStash is not configured; skipping enqueue to '${channel}'.`,
            );
            return false;
        }

        try {
            await this.client.publishJSON({
                url: `${this.serverUrl}/api/${channel}`,
                body: message,
                delay: options?.delay,
                retries: 3,
            });
            return true;
        } catch (error) {
            console.error("Failed to enqueue task via QStash:", error);
            return false;
        }
    }

    async verifySignature(
        body: string,
        signature: string,
        url: string,
    ): Promise<boolean> {
        if (!this.receiver) {
            return false;
        }

        try {
            return await this.receiver.verify({ body, signature, url });
        } catch {
            return false;
        }
    }
}

export function createQStashClient(
    config?: QStashClientConfig,
): QStashClient {
    return new QStashClient(config);
}
