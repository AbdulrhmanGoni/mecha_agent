import type { Redis } from "@upstash/redis";
import { bearerAuth } from "hono/bearer-auth";
import { JwtService } from "./JwtService.ts";
import { publishedAgentOwnerKey } from "../runtime/kvKeys.ts";
import apiKeysResponseMessages from "../constant/response-messages/apiKeysResponsesMessages.ts";
import { Context } from "hono";
import { MiddlewareHandler, Next } from "hono/types";
import { ApiKeysService } from "./ApiKeysService.ts";

export type GuardRouteOptions = {
    permissions?: Permission[];
    sudoOnly?: boolean;
}

export class GuardService {
    constructor(
        private readonly jwtService: JwtService,
        private readonly redis: Redis,
        private readonly apiKeysService: ApiKeysService,
    ) { }

    guardRoute({ permissions, sudoOnly }: GuardRouteOptions): MiddlewareHandler {
        return async (c, next) => {
            const apiKey = c.req.header("Api-Key")
            if (apiKey && !sudoOnly) {
                const response = await this.apiKeysGuard(c, apiKey, { permissions })
                if (response instanceof Response) {
                    return response
                }
                await next()
            } else {
                return this.jwtGuard(c, next)
            }
        }
    }

    async apiKeysGuard(c: Context, apiKey: string, { permissions }: GuardRouteOptions) {
        if (!permissions || permissions.length < 1) {
            return c.json({ error: apiKeysResponseMessages.insufficientPermissions }, 401);
        }

        const apiKeyRecord = await this.apiKeysService.verifyApiKey(apiKey, permissions)
        switch (apiKeyRecord) {
            case this.apiKeysService.InvalidApiKey:
                return c.json({ error: apiKeysResponseMessages.unauthenticateApiKey }, 401);
            case this.apiKeysService.InactiveApiKey:
                return c.json({ error: apiKeysResponseMessages.inactiveApiKey }, 401);
            case this.apiKeysService.InvalidApiKeySecret:
                return c.json({ error: apiKeysResponseMessages.invalidApiKey }, 401);
            case this.apiKeysService.ExpiredApiKey:
                return c.json({ error: apiKeysResponseMessages.expiredApiKey }, 401);
            case this.apiKeysService.InsufficientPermissions:
                return c.json({ error: apiKeysResponseMessages.insufficientPermissions }, 401);
        }

        c.set("userEmail", apiKeyRecord.userEmail);
        c.set("apiKeyId", apiKeyRecord.id);
    }

    jwtGuard(c: Context, next: Next) {
        return bearerAuth<{ Variables: { userEmail: string; "auth-error-message"?: string } }>({
            verifyToken: async (token, c) => {
                const { payload, errorMessage } = await this.jwtService.verifyJwt(token);
                if (payload) {
                    c.set("userEmail", payload.email as string)
                    return true
                }

                if (errorMessage) {
                    c.set("auth-error-message", errorMessage);
                }

                return false;
            },
            noAuthenticationHeader: { message: { error: "Authentication header is missing" } },
            invalidAuthenticationHeader: { message: { error: "Invalid authentication header" } },
            invalidToken: {
                message: (c) => (
                    { error: `Invalid Token: ${c.get("auth-error-message") || "You are not authenticated"}` }
                ),
            },
        })(c, next)
    }

    async publicAgentCheck(c: Context, next: Next) {
        const agentId = c.req.query("agentId") as string;
        const ownerEmail = await this.redis.get<string>(publishedAgentOwnerKey(agentId))
        if (!ownerEmail) {
            return c.json({ error: "Agent not found" }, 404)
        }

        c.set("userEmail", ownerEmail)
        await next()
    }
}