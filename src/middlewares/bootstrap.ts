import { SubscriptionsService } from "../services/SubscriptionsService.ts";
import { InferencesMiddleware } from "./InferencesMiddleware.ts";
import { MetricsMiddleware } from "./MetricsMiddleware.ts";
import type { DatabaseClient, KVStore } from "../runtime/contracts.ts";

type MiddlewaresDependencies = {
    configs: {
        kvStoreClient: KVStore;
        databaseClient: DatabaseClient;
    },
    services: {
        subscriptionsService: SubscriptionsService,
    }
}

export default function bootstrapMiddlewares(dependencies: MiddlewaresDependencies) {
    const metricsMiddleware = new MetricsMiddleware(
        dependencies.configs.kvStoreClient
    );

    const inferencesMiddleware = new InferencesMiddleware(
        dependencies.configs.kvStoreClient,
        dependencies.services.subscriptionsService,
    );

    return {
        metricsMiddleware,
        inferencesMiddleware,
    }
};
