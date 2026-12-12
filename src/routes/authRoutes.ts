import { Hono } from "hono";
import type { Context } from "hono";
import signInValidator from "../validation/auth/signInValidator.ts";
import signUpValidator from "../validation/auth/signUpValidator.ts";
import verifyEmailResponseInputValidator from "../validation/auth/verifyEmailResponseInputValidator.ts";
import verifyEmailRequestInputValidator from "../validation/auth/verifyEmailRequestInputValidator.ts";
import changePasswordInputValidator from "../validation/auth/changePasswordInputValidator.ts";
import resetPasswordInputValidator from "../validation/auth/resetPasswordInputValidator.ts";
import { guardRoute } from "../middlewares/guardMiddleware.ts";
import type { WorkerContextEnv } from "../worker/runtime/dependencies.ts";

export default function authRoutesBuilder() {
    const authRoutes = new Hono<WorkerContextEnv>();

    authRoutes.post('/sign-in',
        signInValidator,
        (c: Context<WorkerContextEnv>) =>
            c.var.dependencies.controllers.authController.signInUser(c)
    );

    authRoutes.post(
        '/sign-up',
        signUpValidator,
        (c: Context<WorkerContextEnv>) =>
            c.var.dependencies.controllers.authController.signUpUser(c)
    );

    authRoutes.get(
        '/verify-email',
        verifyEmailRequestInputValidator,
        (c: Context<WorkerContextEnv>) =>
            c.var.dependencies.controllers.authController.verifyEmailRequest(c)
    );

    authRoutes.post(
        '/verify-email',
        verifyEmailResponseInputValidator,
        (c: Context<WorkerContextEnv>) =>
            c.var.dependencies.controllers.authController.verifyEmailResponse(c)
    );

    authRoutes.post(
        '/change-password',
        guardRoute({ sudoOnly: true }),
        changePasswordInputValidator,
        (c: Context<WorkerContextEnv>) =>
            c.var.dependencies.controllers.authController.changePassword(c)
    );

    authRoutes.post(
        '/reset-password',
        resetPasswordInputValidator,
        (c: Context<WorkerContextEnv>) =>
            c.var.dependencies.controllers.authController.resetPassword(c)
    );

    return authRoutes;
};
