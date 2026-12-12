import { Hono } from "hono";
import type { Context } from "hono";
import insertInstructionsInputValidator from "../validation/instructions/insertInstructionsInputValidator.ts";
import removeInstructionsInputValidator from "../validation/instructions/removeInstructionsInputValidator.ts";
import updateInstructionsInputValidator from "../validation/instructions/updateInstructionsInputValidator.ts";
import queryInstructionsParamsValidator from "../validation/instructions/queryInstructionsParamsValidator.ts";
import { readPermission, writePermission } from "../constant/permissions.ts";
import { guardRoute } from "../middlewares/guardMiddleware.ts";
import type { WorkerContextEnv } from "../worker/runtime/dependencies.ts";

export default function instructionsRoutesBuilder() {
    const instructionsRoutes = new Hono<WorkerContextEnv>();

    instructionsRoutes.get(
        '/',
        guardRoute({ permissions: [readPermission] }),
        queryInstructionsParamsValidator,
        (c: Context<WorkerContextEnv>) =>
            c.var.dependencies.controllers.instructionsController.query(c),
    );

    instructionsRoutes.use(guardRoute({ permissions: [writePermission] }));

    instructionsRoutes.post(
        '/',
        insertInstructionsInputValidator,
        (c: Context<WorkerContextEnv>) =>
            c.var.dependencies.controllers.instructionsController.insert(c),
    );

    instructionsRoutes.patch(
        '/',
        updateInstructionsInputValidator,
        (c: Context<WorkerContextEnv>) =>
            c.var.dependencies.controllers.instructionsController.update(c)
    );

    instructionsRoutes.delete(
        '/',
        removeInstructionsInputValidator,
        (c: Context<WorkerContextEnv>) =>
            c.var.dependencies.controllers.instructionsController.remove(c)
    );

    return instructionsRoutes;
};
