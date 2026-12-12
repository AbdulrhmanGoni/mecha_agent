import { Hono } from "hono";
import type { Context } from "hono";
import type { WorkerContextEnv } from "../worker/runtime/dependencies.ts";

export default function backgroundTasksRoutesBuilder() {
    const backgroundTasksRoutes = new Hono<WorkerContextEnv>();

    backgroundTasksRoutes.post(
        "/",
        (c: Context<WorkerContextEnv>) =>
            c.var.dependencies.controllers.backgroundTasksController.handleBackgroundTask(c)
    );

    return backgroundTasksRoutes;
};
