import { SubscriptionsService } from "../services/SubscriptionsService.ts";
import { InferencesMiddleware } from "./InferencesMiddleware.ts";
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
    const inferencesMiddleware = new InferencesMiddleware(
        dependencies.configs.kvStoreClient,
        dependencies.services.subscriptionsService,
    );

    return {
        inferencesMiddleware,
    }
};
