import type { Redis } from "@upstash/redis";
import type { Context, Next } from "hono";
import chatsResponsesMessages from "../constant/response-messages/chatsResponsesMessages.ts";
import { plans } from "../constant/plans.ts";
import { SubscriptionsService } from "../services/SubscriptionsService.ts";
import {
    getTodayInferenceCount,
    incrementTodayInference,
} from "../runtime/inferences.ts";
import type { WorkerContextEnv } from "../worker/runtime/dependencies.ts";

export class InferencesMiddleware {
    constructor(
        private readonly redis: Redis,
        private readonly subscriptionsService: SubscriptionsService
    ) { }

    async trackInferences(c: Context<WorkerContextEnv>, next: Next) {
        const userEmail = c.get("userEmail");
        const currentInferences = await getTodayInferenceCount(this.redis, userEmail);

        if (currentInferences > 0) {
            const subscription = await this.subscriptionsService.getUserSubscriptionData(userEmail);
            const userPlan = plans.find((p) => p.planName === subscription?.planName) || plans[0];

            if (currentInferences >= userPlan.maxInferencesPerDay) {
                return c.json({ error: chatsResponsesMessages.inferencesLimitReached }, 429)
            }
        }

        await next();

        if (c.get("noInference")) {
            return
        }

        if (c.res.status < 200 || c.res.status > 299) {
            return
        }

        await incrementTodayInference(this.redis, userEmail);
    };
}
