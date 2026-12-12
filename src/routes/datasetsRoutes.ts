import { Hono } from "hono";
import type { Context } from "hono";
import createDatasetInputValidator from "../validation/datasets/createDatasetInputValidator.ts";
import { writePermission } from "../constant/permissions.ts";
import updateDatasetInputValidator from "../validation/datasets/updateDatasetInputValidator.ts";
import { guardRoute } from "../middlewares/guardMiddleware.ts";
import type { WorkerContextEnv } from "../worker/runtime/dependencies.ts";

export default function datasetsRoutesBuilder() {
    const datasetsRoutes = new Hono<WorkerContextEnv>();

    datasetsRoutes.use(guardRoute({ permissions: [writePermission] }));

    datasetsRoutes.post(
        '/',
        createDatasetInputValidator,
        (c: Context<WorkerContextEnv>) =>
            c.var.dependencies.controllers.datasetsController.create(c)
    );

    datasetsRoutes.get(
        '/',
        (c: Context<WorkerContextEnv>) =>
            c.var.dependencies.controllers.datasetsController.getAll(c)
    );

    datasetsRoutes.get(
        '/:datasetId',
        (c: Context<WorkerContextEnv>) =>
            c.var.dependencies.controllers.datasetsController.getOne(c)
    );

    datasetsRoutes.delete(
        '/:datasetId',
        (c: Context<WorkerContextEnv>) =>
            c.var.dependencies.controllers.datasetsController.delete(c)
    );

    datasetsRoutes.patch(
        '/:datasetId',
        updateDatasetInputValidator,
        (c: Context<WorkerContextEnv>) =>
            c.var.dependencies.controllers.datasetsController.update(c)
    );

    return datasetsRoutes;
};
