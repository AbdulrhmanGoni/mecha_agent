import { bootstrapServices } from "../../services/bootstrap.ts";
import bootstrapControllers from "../../controllers/bootstrap.ts";
import bootstrapMiddlewares from "../../middlewares/bootstrap.ts";
import bootstrapRoutes from "../../routes/bootstrap.ts";
import type { WorkerEnv } from "../env.ts";
import { bootstrapWorkerConfigurations } from "./configurations.ts";

export async function buildWorkerApp(env: WorkerEnv) {
    const configurations = await bootstrapWorkerConfigurations(env);

    const services = await bootstrapServices(configurations);

    const middlewares = bootstrapMiddlewares({
        configs: {
            kvStoreClient: configurations.kvStoreClient,
            databaseClient: configurations.databaseClient,
        },
        services: {
            subscriptionsService: services.subscriptionsService,
        },
    });

    const controllers = bootstrapControllers({
        services,
        configs: {
            kvStoreClient: configurations.kvStoreClient,
            qStashClient: configurations.qStashClient,
        },
    });

    return bootstrapRoutes({
        controllers,
        middlewares,
        services: {
            guardService: services.guardService,
        },
    });
}

let appPromise: Promise<Awaited<ReturnType<typeof buildWorkerApp>>> | undefined;

/**
 * Builds the application once per isolate. If bootstrapping fails (for example
 * because a secret is missing), the next request retries instead of being
 * stuck with a rejected promise.
 */
export function getWorkerApp(env: WorkerEnv) {
    appPromise ??= buildWorkerApp(env).catch((error) => {
        appPromise = undefined;
        throw error;
    });

    return appPromise;
}
