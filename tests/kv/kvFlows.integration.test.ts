import { Hono } from "hono";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Redis } from "@upstash/redis";
import { initializeEnvVariables, resetEnvVariablesForTests } from "../../src/configurations/parseEnvironmentVariables.ts";
import { AuthService } from "../../src/services/AuthService.ts";
import { BackgroundTasksService } from "../../src/services/BackgroundTasksService.ts";
import { AgentsService } from "../../src/services/AgentsService.ts";
import { SubscriptionsService } from "../../src/services/SubscriptionsService.ts";
import { InferencesMiddleware } from "../../src/middlewares/InferencesMiddleware.ts";
import { PasswordHasher } from "../../src/helpers/passwordHasher.ts";
import { plans } from "../../src/constant/plans.ts";
import {
    deleteUserInferenceHistory,
    getInferenceSummary,
    getTodayInferenceCount,
    inferenceDateKey,
    incrementTodayInference,
    INFERENCE_RETENTION_SECONDS,
    lastWeekInferenceDates,
} from "../../src/runtime/inferences.ts";
import {
    inferenceKey,
    loginTriesKey,
    otpKey,
    publishedAgentOwnerKey,
    stripeCustomerKey,
    stripeSubscriptionKey,
    verifiedEmailKey,
} from "../../src/runtime/kvKeys.ts";

const url = process.env.UPSTASH_TEST_REDIS_REST_URL;
const token = process.env.UPSTASH_TEST_REDIS_REST_TOKEN;

if (Boolean(url) !== Boolean(token)) {
    throw new Error(
        "Set both UPSTASH_TEST_REDIS_REST_URL and UPSTASH_TEST_REDIS_REST_TOKEN",
    );
}

const redis = url && token ? new Redis({ url, token }) : undefined;
const runId = randomUUID();
const emailFor = (name: string) => `kv-${name}-${runId}@example.com`;
const agentId = `kv-agent-${runId}`;

describe.skipIf(!redis)("Redis-backed service flows", () => {
    beforeAll(() => {
        initializeEnvVariables({
            ENVIRONMENT: "testing",
            DB_HOST: "localhost",
            DB_NAME: "mecha_agent",
            DB_USERNAME: "mecha_agent",
            DB_PASSWORD: "mecha_agent",
            VECTOR_DB_HOST: "localhost",
            JWT_SECRET_KEY: "kv-test-secret",
        });
    });

    afterAll(async () => {
        if (!redis) {
            return;
        }

        const emails = [
            emailFor("otp"),
            emailFor("login"),
            emailFor("quota"),
            emailFor("history"),
            emailFor("delete"),
        ];

        for (const email of emails) {
            await deleteUserInferenceHistory(redis, email);
        }

        await redis.del(
            otpKey(emailFor("otp")),
            verifiedEmailKey(emailFor("otp"), "sign-up"),
            loginTriesKey(emailFor("login")),
            stripeCustomerKey(emailFor("stripe")),
            stripeSubscriptionKey(`cus_${runId}`),
            publishedAgentOwnerKey(agentId),
        );

        resetEnvVariablesForTests();
    });

    it("stores, verifies, and atomically consumes an OTP", async () => {
        const email = emailFor("otp");
        const mails = { send: vi.fn(async () => true) };
        const users = { getByEmail: vi.fn(async () => null) };
        const auth = new AuthService(
            users as never,
            mails as never,
            redis!,
        );

        const sent = await auth.generateAndSendOTP(email);
        expect(sent.otpSent).toBe(true);
        expect(sent.otp).toMatch(/^\d{6}$/);
        expect(mails.send).toHaveBeenCalledOnce();

        const stored = await redis!.get<{ otp: string; signature: string }>(otpKey(email));
        expect(stored).toEqual({ otp: sent.otp, signature: sent.signature });

        const otpTtl = await redis!.pttl(otpKey(email));
        expect(otpTtl).toBeGreaterThan(0);
        expect(otpTtl).toBeLessThanOrEqual(180_000);

        await expect(
            auth.verifyOTP({
                email,
                otp: "000000",
                signature: sent.signature!,
                purpose: "sign-up",
            }),
        ).resolves.toBe(false);
        expect(await redis!.get(otpKey(email))).not.toBeNull();

        await expect(
            auth.verifyOTP({
                email,
                otp: sent.otp!,
                signature: sent.signature!,
                purpose: "sign-up",
            }),
        ).resolves.toBe(true);

        expect(await redis!.get(otpKey(email))).toBeNull();
        const verifiedKey = verifiedEmailKey(email, "sign-up");
        expect(await redis!.get<boolean>(verifiedKey)).toBe(true);
        expect(await redis!.pttl(verifiedKey))
            .toBeGreaterThan(0);
    }, 30_000);

    it("blocks login after the configured number of failed attempts", async () => {
        const email = emailFor("login");
        const password = "correct-password";
        const hashedPassword = await PasswordHasher.hash(password);
        const user = {
            username: "Phase Two",
            email,
            avatar: null,
            password: hashedPassword,
            signingMethod: "credentials",
        };
        const getByEmail = vi.fn(async () => user);
        const update = vi.fn(async () => true);
        const auth = new AuthService(
            { getByEmail, update } as never,
            { send: vi.fn(async () => true) } as never,
            redis!,
        );

        for (let attempt = 1; attempt <= 10; attempt++) {
            const result = await auth.signInUser({
                email,
                password: "wrong-password",
                signingMethod: "credentials",
            });
            expect(result).toMatchObject({ success: false });
        }

        const triesKey = loginTriesKey(email);
        expect(await redis!.get<number>(triesKey)).toBe(10);
        expect(await redis!.pttl(triesKey))
            .toBeGreaterThan(0);

        const blocked = await auth.signInUser({
            email,
            password,
            signingMethod: "credentials",
        });
        expect(blocked).toEqual({ success: false, tooManyTries: true });
        expect(getByEmail).toHaveBeenCalledTimes(10);

        await redis!.del(triesKey);
        const signedIn = await auth.signInUser({
            email,
            password,
            signingMethod: "credentials",
        });
        expect(signedIn).toMatchObject({ success: true });
        expect(await redis!.get(triesKey)).toBeNull();
        expect(update).toHaveBeenCalledOnce();
    }, 30_000);

    it("enforces the inference quota and ignores skipped or failed inferences", async () => {
        const email = emailFor("quota");
        const max = plans[0].maxInferencesPerDay;
        const today = inferenceDateKey();
        const inferencesKey = inferenceKey(email);
        const seen: string[] = [];
        const middleware = new InferencesMiddleware(
            redis!,
            {
                getUserSubscriptionData: vi.fn(async () => null),
            } as unknown as SubscriptionsService,
        );
        const app = new Hono<{
            Variables: { userEmail: string; noInference: boolean };
        }>();

        app.use("*", async (c, next) => {
            c.set("userEmail", email);
            await next();
        });

        app.post(
            "/infer",
            (c, next) =>
                middleware.trackInferences(c as never, next),
            (c) => {
                seen.push("infer");
                return c.json({ ok: true });
            },
        );
        app.post(
            "/skipped",
            (c, next) =>
                middleware.trackInferences(c as never, next),
            (c) => {
                seen.push("skipped");
                c.set("noInference" as never, true as never);
                return c.json({ ok: true });
            },
        );
        app.post(
            "/failed",
            (c, next) =>
                middleware.trackInferences(c as never, next),
            (c) => {
                seen.push("failed");
                return c.json({ error: "model unavailable" }, 503);
            },
        );

        await redis!.hset(inferencesKey, { [today]: max - 1 });

        const lastAllowed = await app.request("/infer", { method: "POST" });
        expect(lastAllowed.status).toBe(200);
        expect(await redis!.hget<number>(inferencesKey, today)).toBe(max);
        expect(await redis!.pttl(inferencesKey))
            .toBeGreaterThan(0);
        expect(await redis!.pttl(inferencesKey))
            .toBeLessThanOrEqual(INFERENCE_RETENTION_SECONDS * 1000);

        const blocked = await app.request("/infer", { method: "POST" });
        expect(blocked.status).toBe(429);
        expect(await redis!.hget<number>(inferencesKey, today)).toBe(max);

        await redis!.hset(inferencesKey, { [today]: 0 });

        expect((await app.request("/skipped", { method: "POST" })).status).toBe(200);
        expect((await app.request("/failed", { method: "POST" })).status).toBe(503);
        expect(await redis!.hget<number>(inferencesKey, today)).toBe(0);
        expect(await getTodayInferenceCount(redis!, email)).toBe(0);
        expect(seen).toEqual(["infer", "skipped", "failed"]);
    }, 30_000);

    it("resolves Stripe customers and subscriptions from Redis", async () => {
        const email = emailFor("stripe");
        const customerId = `cus_${runId}`;
        const subscription = {
            subscriptionId: `sub_${runId}`,
            planName: "Pro",
            status: "active",
            cancelAtEnd: false,
        };
        const stripe = {
            getCustomerId: vi.fn(async () => customerId),
            createSubscriptionSession: vi.fn(async () => ({
                url: "https://checkout.example.com/session",
            })),
            verifyCheckoutSession: vi.fn(async () => true),
            syncCustomerSubscription: vi.fn(async () => undefined),
        };
        const subscriptions = new SubscriptionsService(
            stripe as never,
            redis!,
        );

        await redis!.set(stripeCustomerKey(email), customerId);
        await redis!.set(
            stripeSubscriptionKey(customerId),
            subscription,
        );

        await expect(subscriptions.getUserSubscriptionData(email))
            .resolves.toEqual(subscription);

        await expect(
            subscriptions.onCheckoutSuccess(email, `cs_${runId}`),
        ).resolves.toBe(true);
        expect(stripe.syncCustomerSubscription).toHaveBeenCalledWith(customerId);

        await expect(
            subscriptions.createSubscriptionSession(email, plans[1]),
        ).resolves.toMatchObject({ success: true });

        await redis!.del(stripeCustomerKey(email));
        await expect(subscriptions.getUserSubscriptionData(email))
            .resolves.toBeNull();
    }, 30_000);

    it("maintains the published-agent cache when publishing state changes", async () => {
        const email = emailFor("stripe");
        const transaction = {
            begin: vi.fn(async () => undefined),
            queryObject: vi.fn(async () => ({ rows: [], rowCount: 1 })),
            commit: vi.fn(async () => undefined),
            rollback: vi.fn(async () => undefined),
        };
        const db = {
            createTransaction: vi.fn(() => transaction),
        };
        const agents = new AgentsService(
            db as never,
            {} as never,
            redis!,
            {} as never,
            {} as never,
        );
        const cacheKey = publishedAgentOwnerKey(agentId);

        await expect(
            agents.updateAgentPublishingState(agentId, email, false),
        ).resolves.toBe(true);
        expect(await redis!.get<string>(cacheKey)).toBe(email);

        await expect(
            agents.updateAgentPublishingState(agentId, email, true),
        ).resolves.toBe(true);
        expect(await redis!.get(cacheKey)).toBeNull();

        transaction.queryObject
            .mockResolvedValueOnce({ rows: [], rowCount: 1 })
            .mockResolvedValueOnce({ rows: [], rowCount: 0 });
        await expect(
            agents.updateAgentPublishingState(agentId, email, false),
        ).resolves.toBe(false);
        expect(await redis!.get(cacheKey)).toBeNull();
        expect(transaction.rollback).toHaveBeenCalled();
    }, 30_000);

    it("derives the weekly inference history from the user hash", async () => {
        const email = emailFor("history");
        const now = new Date();
        const today = inferenceDateKey(now);
        const inferencesKey = inferenceKey(email);
        const pastDates = lastWeekInferenceDates(now);
        const staleDate = new Date(now);
        staleDate.setUTCDate(staleDate.getUTCDate() - 20);

        await redis!.hset(inferencesKey, {
            [pastDates[0]]: 7,
            [pastDates[2]]: 3,
            [inferenceDateKey(staleDate)]: 1,
        });

        const initial = await getInferenceSummary(redis!, email, now);
        expect(initial.current).toBe(0);
        expect(initial.lastWeek).toEqual([7, 0, 3, 0, 0, 0, 0]);

        await redis!.hset(inferencesKey, { [today]: 2 });
        expect(await getTodayInferenceCount(redis!, email, now)).toBe(2);
        expect((await getInferenceSummary(redis!, email, now)).current).toBe(2);

        await incrementTodayInference(redis!, email, now);
        expect(await redis!.hget<number>(inferencesKey, today)).toBe(3);
        expect(await redis!.hget<number>(inferencesKey, inferenceDateKey(staleDate)))
            .toBeNull();
        expect(await redis!.pttl(inferencesKey))
            .toBeGreaterThan(0);
    }, 30_000);

    it("deletes legacy user KV records", async () => {
        const email = emailFor("delete");
        const customerId = `cus_${runId}`;
        const inferencesKey = inferenceKey(email);
        const today = inferenceDateKey();
        const yesterday = lastWeekInferenceDates()[0];
        const instructions = {
            clearUserInstructions: vi.fn(async () => undefined),
        };
        const objectStorage = { deleteAvatars: vi.fn(async () => true) };
        const db = {
            queryObject: vi.fn(async () => ({ rows: [], rowCount: 0 })),
        };
        const tasks = new BackgroundTasksService(
            redis!,
            db as never,
            instructions as never,
            objectStorage as never,
        );

        await redis!.hset(inferencesKey, { [today]: 12, [yesterday]: 1 });
        await redis!.set(stripeCustomerKey(email), customerId);
        await redis!.set(
            stripeSubscriptionKey(customerId),
            { subscriptionId: `sub_${runId}`, status: "active" },
        );

        await tasks.handleTask({
            task: "delete_user_legacy",
            payload: { userEmail: email },
        });

        expect(instructions.clearUserInstructions).toHaveBeenCalledWith(email);
        expect(await redis!.get(inferencesKey)).toBeNull();
        expect(await redis!.get(stripeCustomerKey(email))).toBeNull();
        expect(await redis!.get(stripeSubscriptionKey(customerId))).toBeNull();
        expect(objectStorage.deleteAvatars).toHaveBeenCalledOnce();
    }, 30_000);
});
