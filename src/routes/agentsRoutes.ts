import { Hono } from "hono";
import type { Context } from "hono";
import createAgentInputValidator from "../validation/agents/createAgentInputValidator.ts";
import updateAgentInputValidator from "../validation/agents/updateAgentInputValidator.ts";
import { writePermission, readPermission, inferencePermission } from "../constant/permissions.ts";
import { guardRoute } from "../middlewares/guardMiddleware.ts";
import type { WorkerContextEnv } from "../worker/runtime/dependencies.ts";

export default function agentsRoutesBuilder() {
    const agentsRoutes = new Hono<WorkerContextEnv>();

    agentsRoutes.get(
        '/',
        guardRoute({ permissions: [readPermission] }),
        (c: Context<WorkerContextEnv>) =>
            c.var.dependencies.controllers.agentsController.getAll(c)
    );

    agentsRoutes.get(
        '/:agentId',
        guardRoute({ permissions: [readPermission] }),
        (c: Context<WorkerContextEnv>) =>
            c.var.dependencies.controllers.agentsController.getOne(c)
    );

    agentsRoutes.get(
        '/public/:agentId',
        (c: Context<WorkerContextEnv>) =>
            c.var.dependencies.controllers.agentsController.getPublishedAgent(c)
    );

    agentsRoutes.post(
        '/:agentId/publish',
        guardRoute({ permissions: [readPermission, writePermission, inferencePermission] }),
        (c: Context<WorkerContextEnv>) =>
            c.var.dependencies.controllers.agentsController.publishAgent(c)
    );

    agentsRoutes.post(
        '/:agentId/unpublish',
        guardRoute({ permissions: [readPermission, writePermission, inferencePermission] }),
        (c: Context<WorkerContextEnv>) =>
            c.var.dependencies.controllers.agentsController.unpublishAgent(c)
    );

    agentsRoutes.patch(
        '/:agentId/dataset',
        guardRoute({ permissions: [readPermission, writePermission, inferencePermission] }),
        (c: Context<WorkerContextEnv>) =>
            c.var.dependencies.controllers.agentsController.setDataset(c)
    );

    agentsRoutes.use(guardRoute({ permissions: [writePermission] }))

    agentsRoutes.post(
        '/',
        createAgentInputValidator,
        (c: Context<WorkerContextEnv>) =>
            c.var.dependencies.controllers.agentsController.create(c)
    );

    agentsRoutes.delete(
        '/:agentId',
        (c: Context<WorkerContextEnv>) =>
            c.var.dependencies.controllers.agentsController.delete(c)
    );

    agentsRoutes.patch(
        '/:agentId',
        updateAgentInputValidator,
        (c: Context<WorkerContextEnv>) =>
            c.var.dependencies.controllers.agentsController.update(c)
    );

    return agentsRoutes;
};
