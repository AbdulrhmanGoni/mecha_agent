import { bootstrapServices } from "../../services/bootstrap.ts";
import bootstrapControllers from "../../controllers/bootstrap.ts";
import bootstrapMiddlewares from "../../middlewares/bootstrap.ts";
import bootstrapRoutes from "../../routes/bootstrap.ts";
import type { WorkerEnv } from "../env.ts";
import { bootstrapWorkerConfigurations } from "./configurations.ts";
import type { WorkerRequestLifecycle } from "./lifecycle.ts";

export async function buildWorkerApp(
    env: WorkerEnv,
    lifecycle: WorkerRequestLifecycle,
) {
    try {
        const configurations = await bootstrapWorkerConfigurations(env, lifecycle);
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
    } catch (error) {
        await lifecycle.close();
        throw error;
    }
}
