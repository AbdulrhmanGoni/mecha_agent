import type { Redis } from "@upstash/redis";
import { SubscriptionsService } from "../services/SubscriptionsService.ts";
import { InferencesMiddleware } from "./InferencesMiddleware.ts";
import type { DatabaseClient } from "../runtime/contracts.ts";

type MiddlewaresDependencies = {
    configs: {
        redis: Redis;
        databaseClient: DatabaseClient;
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
