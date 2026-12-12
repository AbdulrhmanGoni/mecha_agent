import { Hono } from "hono";
import type { Context } from "hono";
import type { WorkerContextEnv } from "../worker/runtime/dependencies.ts";

export default function subscriptionsRoutesBuilder() {
    const subscriptionsRoutes = new Hono<WorkerContextEnv>();

    subscriptionsRoutes.get(
        '/plans',
        (c: Context<WorkerContextEnv>) =>
            c.var.dependencies.controllers.subscriptionsController.getPlans(c)
    );

    // Session, checkout, webhook and (de)activation routes stay disabled until
    // a real payment gateway is wired; see Plan.md.

    return subscriptionsRoutes;
};
