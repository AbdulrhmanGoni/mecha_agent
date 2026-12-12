import type { MiddlewareHandler } from "hono";
import bootstrapControllers from "../../controllers/bootstrap.ts";
import bootstrapMiddlewares from "../../middlewares/bootstrap.ts";
import { bootstrapServices } from "../../services/bootstrap.ts";
import type { WorkerEnv } from "../env.ts";
import { bootstrapWorkerConfigurations } from "./configurations.ts";
import { WorkerRequestLifecycle } from "./lifecycle.ts";

export type WorkerConfigurations = Awaited<
    ReturnType<typeof bootstrapWorkerConfigurations>
>;
export type WorkerServices = ReturnType<typeof bootstrapServices>;
export type WorkerControllers = ReturnType<typeof bootstrapControllers>;
export type WorkerMiddlewares = ReturnType<typeof bootstrapMiddlewares>;

export type WorkerDependencies = {
    configurations: WorkerConfigurations;
    services: WorkerServices;
    controllers: WorkerControllers;
    middlewares: WorkerMiddlewares;
};

export type WorkerContextEnv = {
    Bindings: WorkerEnv;
    Variables: {
        dependencies: WorkerDependencies;
        userEmail: string;
        apiKeyId: string;
        noInference: boolean;
        "auth-error-message"?: string;
    };
};

export async function buildWorkerDependencies(
    env: WorkerEnv,
    lifecycle: WorkerRequestLifecycle,
): Promise<WorkerDependencies> {
    const configurations = await bootstrapWorkerConfigurations(env, lifecycle);
    const services = bootstrapServices(configurations);

    const middlewares = bootstrapMiddlewares({
        configs: {
            redis: configurations.redis,
        },
        services: {
            subscriptionsService: services.subscriptionsService,
        },
    });

    const controllers = bootstrapControllers({
        services,
        configs: {
            qStashClient: configurations.qStashClient,
        },
    });

    return { configurations, services, controllers, middlewares };
}

export const withWorkerDependencies: MiddlewareHandler<WorkerContextEnv> = async (
    c,
    next,
) => {
    const lifecycle = new WorkerRequestLifecycle();

    try {
        const dependencies = await buildWorkerDependencies(c.env, lifecycle);
        c.set("dependencies", dependencies);
        await next();
    } finally {
        const closing = lifecycle.close();

        try {
            c.executionCtx.waitUntil(closing);
        } catch {
            // Node's `app.request()` has no ExecutionContext. Closing is still
            // safe to start; local test callers don't need to await it.
            void closing.catch((error) => {
                console.error("Failed to close Worker request resources:", error);
            });
        }
    }
};
