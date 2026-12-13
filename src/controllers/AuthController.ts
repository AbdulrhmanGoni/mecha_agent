import { Context } from "hono";
import { AuthService } from "../services/AuthService.ts";
import authResponsesMessages, { authErrorCodes } from "../constant/response-messages/authResponsesMessages.ts";
import type { WorkerContextEnv } from "../worker/runtime/dependencies.ts";

export class AuthController {
    constructor(private authService: AuthService) { }

    async signUpUser(c: Context<WorkerContextEnv, never, { out: { json: SignUpUserInput } }>) {
        const userInput = c.req.valid("json");

        const result = await this.authService.signUpUser(userInput);

        if (result.newUser) {
            return c.json({ result: result.newUser });
        }

        if (result.userExists) {
            const signingExistingUserQuery = c.req.query("signing-existing-user");

            if (signingExistingUserQuery && ["true", "yes", "1"].includes(signingExistingUserQuery)) {
                return this.signInUser(c)
            }

            if (result.notSameSigningMethod) {
                return c.json({ error: authResponsesMessages.userSignedUpWithAnotherMethod, code: authErrorCodes.userSignedUpWithAnotherMethod }, 400)
            }

            return c.json({ error: authResponsesMessages.userAlreadyExisting, code: authErrorCodes.userAlreadyExisting }, 400)
        }

        if (result.notVerifiedEmail) {
            return c.json({ error: authResponsesMessages.notVerifiedEmail, code: authErrorCodes.notVerifiedEmail }, 400)
        }

        throw new Error("Failed to sign up a new user");
    }

    async signInUser(c: Context<WorkerContextEnv, never, { out: { json: SignInUserInput } }>) {
        const userInput = c.req.valid("json");
        const result = await this.authService.signInUser(userInput);

        if (result.success && result.user) {
            return c.json({ result: result.user });
        }

        if (result.tooManyTries) {
            return c.json({ error: authResponsesMessages.tooManyTries, code: authErrorCodes.tooManyTries }, 429);
        }

        if (result.wrongSigningMethod) {
            return c.json({ error: authResponsesMessages.userSignedUpWithAnotherMethod, code: authErrorCodes.userSignedUpWithAnotherMethod }, 401);
        }

        if (result.noUser) {
            return c.json({ error: authResponsesMessages.noUser, code: authErrorCodes.noUser }, 401);
        }

        return c.json({ error: authResponsesMessages.wrongCredentials, code: authErrorCodes.wrongCredentials }, 401);
    }

    async verifyEmailRequest(c: Context<WorkerContextEnv, never, { out: { query: verifyEmailRequestInput } }>) {
        const { email, checkExistance } = c.req.valid("query");

        if (checkExistance) {
            const emailExists = await this.authService.checkEmailExistance(email)
            return c.json({ result: emailExists });
        }

        const { otpSent, signature } = await this.authService.generateAndSendOTP(email)
        if (otpSent) {
            return c.json({ result: signature });
        }

        return c.json({ error: authResponsesMessages.failedToSendOTP, code: authErrorCodes.failedToSendOTP }, 400);
    }

    async verifyEmailResponse(c: Context<WorkerContextEnv, never, { out: { query: VerifyEmailResponseInput } }>) {
        const input = c.req.valid("query");

        const verified = await this.authService.verifyOTP(input)
        if (verified) {
            return c.json({ result: true });
        }

        return c.json({ error: authResponsesMessages.failedToVerifyOTP, code: authErrorCodes.failedToVerifyOTP }, 400);
    }

    async changePassword(c: Context<WorkerContextEnv, never, { out: { json: ChangePasswordInput } }>) {
        const input = c.req.valid("json");
        const userEmail = c.get("userEmail");

        const { success, wrongSigningMethod, wrongPassword } = await this.authService.changePassword(userEmail, input);

        if (success) {
            return c.json({ result: authResponsesMessages.passwordChangedSuccessfully });
        }

        if (wrongPassword) {
            return c.json({ error: authResponsesMessages.wrongCurrentPassword, code: authErrorCodes.wrongCurrentPassword }, 400);
        }

        if (wrongSigningMethod) {
            return c.json({ error: authResponsesMessages.passwordCantBeChanged, code: authErrorCodes.passwordCantBeChanged }, 400);
        }

        throw new Error(authResponsesMessages.unexpectedChangePasswordError)
    }

    async resetPassword(c: Context<WorkerContextEnv, never, { out: { json: ResetPasswordInput } }>) {
        const { email, newPassword } = c.req.valid("json");

        const { success, notVerifiedEmail, wrongSigningMethod } = await this.authService.resetPassword(email, newPassword)

        if (success) {
            return c.json({ result: authResponsesMessages.passwordResetSuccessfully });
        }

        if (notVerifiedEmail) {
            return c.json({ error: authResponsesMessages.notVerifiedEmail, code: authErrorCodes.notVerifiedEmail }, 400)
        }

        if (wrongSigningMethod) {
            return c.json({ error: authResponsesMessages.passwordCantBeChanged, code: authErrorCodes.passwordCantBeChanged }, 400)
        }

        throw new Error(authResponsesMessages.resetPasswordFailed)
    }
}
