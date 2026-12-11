import type { Redis } from "@upstash/redis";
import { SubscriptionsService } from "../services/SubscriptionsService.ts";
import { InferencesMiddleware } from "./InferencesMiddleware.ts";

type MiddlewaresDependencies = {
    configs: {
        redis: Redis;
    },
    services: {
        subscriptionsService: SubscriptionsService,
    }
}

export default function bootstrapMiddlewares(dependencies: MiddlewaresDependencies) {
    const inferencesMiddleware = new InferencesMiddleware(
        dependencies.configs.redis,
        dependencies.services.subscriptionsService,
    );

    return {
        inferencesMiddleware,
    }
};
