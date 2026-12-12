import { Hono } from "hono";
import type { Context } from "hono";
import listApiKeysParamsValidator from "../validation/apiKeys/listApiKeysParamsValidator.ts";
import createApiKeyInputValidator from "../validation/apiKeys/createApiKeyInputValidator.ts";
import apiKeysIdsInputValidator from "../validation/apiKeys/apiKeysIdsInputValidator.ts";
import { readPermission, writePermission } from "../constant/permissions.ts";
import { guardRoute } from "../middlewares/guardMiddleware.ts";
import type { WorkerContextEnv } from "../worker/runtime/dependencies.ts";

export default function apiKeysRoutesBuilder() {
    const apiKeysRoutes = new Hono<WorkerContextEnv>();

    apiKeysRoutes.get('/',
        guardRoute({ permissions: [readPermission] }),
        listApiKeysParamsValidator,
        (c: Context<WorkerContextEnv>) =>
            c.var.dependencies.controllers.apiKeysController.getAll(c)
    );

    apiKeysRoutes.use(guardRoute({ permissions: [writePermission] }));

    apiKeysRoutes.post(
        '/',
        createApiKeyInputValidator,
        (c: Context<WorkerContextEnv>) =>
            c.var.dependencies.controllers.apiKeysController.create(c)
    );

    apiKeysRoutes.delete(
        '/',
        apiKeysIdsInputValidator,
        (c: Context<WorkerContextEnv>) =>
            c.var.dependencies.controllers.apiKeysController.delete(c)
    );

    apiKeysRoutes.patch(
        '/deactivate',
        apiKeysIdsInputValidator,
        (c: Context<WorkerContextEnv>) =>
            c.var.dependencies.controllers.apiKeysController.deactivate(c)
    );

    apiKeysRoutes.patch(
        '/activate',
        apiKeysIdsInputValidator,
        (c: Context<WorkerContextEnv>) =>
            c.var.dependencies.controllers.apiKeysController.activate(c)
    );

    return apiKeysRoutes;
};
