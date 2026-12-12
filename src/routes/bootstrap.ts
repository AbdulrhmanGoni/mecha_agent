import { Hono } from "hono";
import chatsRoutesBuilder from "./chatsRoutes.ts";
import instructionsRoutesBuilder from "./instructionsRoutes.ts";
import apiKeysRoutesBuilder from "./apiKeysRoutes.ts";
import authRoutesBuilder from "./authRoutes.ts";
import agentsRoutesBuilder from "./agentsRoutes.ts";
import datasetsRoutesBuilder from "./datasetsRoutes.ts";
import usersRoutesBuilder from "./usersRoutes.ts";
import globalErrorsHandler from "../helpers/globalErrorsHandler.ts";
import subscriptionsRoutesBuilder from "./subscriptionsRoutes.ts";
import backgroundTasksRoutesBuilder from "./backgroundTasksRoutes.ts";
import {
    withWorkerDependencies,
    type WorkerContextEnv,
} from "../worker/runtime/dependencies.ts";

/**
 * Builds the API route tree once. Request-scoped services, controllers and the
 * database lifecycle are created by `withWorkerDependencies` for each request.
 */
export default function bootstrapRoutes() {
    const api = new Hono<WorkerContextEnv>();

    api.use("*", withWorkerDependencies);

    api.route('/auth', authRoutesBuilder());
    api.route('/users', usersRoutesBuilder());
    api.route('/agents', agentsRoutesBuilder());
    api.route('/instructions', instructionsRoutesBuilder());
    api.route('/api-keys', apiKeysRoutesBuilder());
    api.route('/chats', chatsRoutesBuilder());
    api.route('/datasets', datasetsRoutesBuilder());
    api.route('/subscriptions', subscriptionsRoutesBuilder());
    api.route('/background-tasks', backgroundTasksRoutesBuilder());

    api.onError(globalErrorsHandler);

    return api;
};
