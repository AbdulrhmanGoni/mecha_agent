import parsedEnvVariables from "../../configurations/parseEnvironmentVariables.ts";
import type { MailsSender } from "../../runtime/contracts.ts";

/**
 * Workers cannot open raw SMTP connections, so the Worker uses Mailjet's HTTP
 * API. In development, an unconfigured sender logs the message (including the
 * OTP) and reports success so the auth flow remains testable locally.
 */
export class WorkerMailsSender implements MailsSender {
    async send(options: SendMailOptions): Promise<boolean> {
        const apiKey = parsedEnvVariables.MAIL_SENDER_KEY;
        const apiSecret = parsedEnvVariables.MAIL_SENDER_PASS;
        const sender = parsedEnvVariables.MAIL_SENDER_USER;
        const isProduction = parsedEnvVariables.ENVIRONMENT === "production";

        if (isProduction) {
            if (!apiKey || !apiSecret || !sender) {
                throw new Error(
                    "MAIL_SENDER_KEY, MAIL_SENDER_PASS and MAIL_SENDER_USER are required in production",
                );
            }
        }

        if (!apiKey || !apiSecret || !sender) {
            console.log(
                `[mail:dev] to=${options.to.join(",")} subject=${options.subject}\n${options.text}`,
            );
            return true;
        }

        const response = await fetch("https://api.mailjet.com/v3.1/send", {
            method: "POST",
            headers: {
                Authorization: `Basic ${btoa(`${apiKey}:${apiSecret}`)}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                Messages: [
                    {
                        From: { Email: sender, Name: "Mecha Agent" },
                        To: options.to.map((email) => ({ Email: email })),
                        Subject: options.subject,
                        TextPart: options.text,
                        HTMLPart: options.html,
                    },
                ],
            }),
        });

        if (!response.ok) {
            console.error(
                "Mailjet rejected the message:",
                response.status,
                await response.text(),
            );
            return false;
        }

        return true;
    }
}
