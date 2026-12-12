import { Hono } from "hono";
import type { Context } from "hono";
import { readPermission, writePermission } from "../constant/permissions.ts";
import updateUserDataInputValidator from "../validation/users/updateUserDataInputValidator.ts";
import { guardRoute } from "../middlewares/guardMiddleware.ts";
import type { WorkerContextEnv } from "../worker/runtime/dependencies.ts";

export default function usersRoutesBuilder() {
    const usersRoutes = new Hono<WorkerContextEnv>();

    usersRoutes.get('/',
        guardRoute({ permissions: [readPermission] }),
        (c: Context<WorkerContextEnv>) =>
            c.var.dependencies.controllers.usersController.getUserData(c)
    );

    usersRoutes.patch('/',
        guardRoute({ permissions: [writePermission] }),
        updateUserDataInputValidator,
        (c: Context<WorkerContextEnv>) =>
            c.var.dependencies.controllers.usersController.updateUserData(c)
    );

    usersRoutes.delete('/',
        guardRoute({ sudoOnly: true }),
        (c: Context<WorkerContextEnv>) =>
            c.var.dependencies.controllers.usersController.deleteAccount(c)
    );

    return usersRoutes;
};
