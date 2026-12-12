import { Hono } from "hono";
import type { Context } from "hono";
import startChatInputValidator from "../validation/chats/startChatInputValidator.ts";
import continueChatInputValidator from "../validation/chats/continueChatInputValidator.ts";
import getChatMessagesInputValidator from "../validation/chats/getChatMessagesInputValidator.ts";
import deleteChatInputValidator from "../validation/chats/deleteChatInputValidator.ts";
import { inferencePermission, readPermission, writePermission } from "../constant/permissions.ts";
import { guardRoute, publicAgentCheck } from "../middlewares/guardMiddleware.ts";
import { trackInferences } from "../middlewares/trackInferences.ts";
import type { WorkerContextEnv } from "../worker/runtime/dependencies.ts";

export default function chatsRoutesBuilder() {
    const chatsRoutes = new Hono<WorkerContextEnv>();

    chatsRoutes.get('/',
        guardRoute({ permissions: [readPermission] }),
        (c: Context<WorkerContextEnv>) =>
            c.var.dependencies.controllers.chatsController.getChats(c)
    );

    chatsRoutes.post(
        '/new',
        guardRoute({ permissions: [inferencePermission] }),
        startChatInputValidator,
        trackInferences,
        (c: Context<WorkerContextEnv>) =>
            c.var.dependencies.controllers.chatsController.startPrivateChat(c)
    );

    chatsRoutes.post(
        '/:chatId',
        guardRoute({ permissions: [inferencePermission] }),
        continueChatInputValidator,
        trackInferences,
        (c: Context<WorkerContextEnv>) =>
            c.var.dependencies.controllers.chatsController.continuePrivateChat(c)
    );

    chatsRoutes.get(
        '/:chatId',
        guardRoute({ permissions: [inferencePermission] }),
        getChatMessagesInputValidator,
        (c: Context<WorkerContextEnv>) =>
            c.var.dependencies.controllers.chatsController.getPrivateChatMessages(c)
    );

    chatsRoutes.delete(
        '/:chatId',
        guardRoute({ permissions: [writePermission] }),
        deleteChatInputValidator,
        (c: Context<WorkerContextEnv>) =>
            c.var.dependencies.controllers.chatsController.deleteChat(c)
    );

    chatsRoutes.post(
        '/public/new',
        startChatInputValidator,
        publicAgentCheck,
        trackInferences,
        (c: Context<WorkerContextEnv>) =>
            c.var.dependencies.controllers.chatsController.startPublicChat(c)
    );

    chatsRoutes.post(
        '/public/:chatId',
        continueChatInputValidator,
        publicAgentCheck,
        trackInferences,
        (c: Context<WorkerContextEnv>) =>
            c.var.dependencies.controllers.chatsController.continuePublicChat(c)
    );

    chatsRoutes.get(
        '/public/:chatId',
        getChatMessagesInputValidator,
        publicAgentCheck,
        (c: Context<WorkerContextEnv>) =>
            c.var.dependencies.controllers.chatsController.getPublicChatMessages(c)
    );

    return chatsRoutes;
};
