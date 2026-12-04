import { Hono } from "hono";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { initializeEnvVariables, resetEnvVariablesForTests } from "../../src/configurations/parseEnvironmentVariables.ts";
import { AuthService } from "../../src/services/AuthService.ts";
import { BackgroundTasksService } from "../../src/services/BackgroundTasksService.ts";
import { AgentsService } from "../../src/services/AgentsService.ts";
import { SubscriptionsService } from "../../src/services/SubscriptionsService.ts";
import { MetricsController } from "../../src/controllers/MetricsController.ts";
import { MetricsMiddleware } from "../../src/middlewares/MetricsMiddleware.ts";
import { InferencesMiddleware } from "../../src/middlewares/InferencesMiddleware.ts";
import { PasswordHasher } from "../../src/helpers/passwordHasher.ts";
import { plans } from "../../src/constant/plans.ts";
import { UpstashKvStore } from "../../src/runtime/upstashKv.ts";
import { encodeKey } from "../../src/runtime/kvCodec.ts";
import type { KVKey } from "../../src/runtime/contracts.ts";

const url = process.env.UPSTASH_TEST_REDIS_REST_URL;
const token = process.env.UPSTASH_TEST_REDIS_REST_TOKEN;

if (Boolean(url) !== Boolean(token)) {
    throw new Error(
        "Set both UPSTASH_TEST_REDIS_REST_URL and UPSTASH_TEST_REDIS_REST_TOKEN",
    );
}

const store = url && token ? UpstashKvStore.fromConfig(url, token) : undefined;
const runId = randomUUID();
const emailFor = (name: string) => `phase2-${name}-${runId}@example.com`;
const agentId = `phase2-agent-${runId}`;

async function redisCommand<T>(...command: Array<string | number>): Promise<T> {
    const response = await fetch(url!, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify(command),
    });
    const body = (await response.json()) as { result: T; error?: string };

    if (body.error) {
        throw new Error(body.error);
    }

    return body.result;
}

describe.skipIf(!store)("KV-backed service flows", () => {
    beforeAll(() => {
        initializeEnvVariables({
            ENVIRONMENT: "testing",
            DB_HOST: "localhost",
            DB_NAME: "mecha_agent",
            DB_USERNAME: "mecha_agent",
            DB_PASSWORD: "mecha_agent",
            VECTOR_DB_HOST: "localhost",
            JWT_SECRET_KEY: "phase2-test-secret",
        });
    });

    afterAll(async () => {
        if (!store) {
            return;
        }

        const keys: KVKey[] = [
            ["OTPs", emailFor("otp")],
            ["verified-emails", "sign-up", emailFor("otp")],
            ["login-tries", emailFor("login")],
            ["inferences", emailFor("quota")],
            ["inferences", emailFor("reset-a")],
            ["inferences", emailFor("reset-b")],
            ["last-week-inferences", emailFor("reset-a")],
            ["last-week-inferences", emailFor("reset-b")],
            ["inferences", emailFor("delete")],
            ["last-week-inferences", emailFor("delete")],
            ["stripe", "customers", emailFor("stripe")],
            ["stripe", "subscriptions", `cus_${runId}`],
            ["published_agent_owner", agentId],
        ];

        const cleanup = store.atomic();
        for (const key of keys) {
            cleanup.delete(key);
        }
        for await (const entry of store.list({ prefix: ["total_http_requests"] })) {
            if (String(entry.key[1]).includes(runId)) {
                cleanup.delete(entry.key);
            }
        }
        await cleanup.commit();

        resetEnvVariablesForTests();
    });

    it("stores, verifies, and atomically consumes an OTP", async () => {
        const email = emailFor("otp");
        const mails = { send: vi.fn(async () => true) };
        const users = { getByEmail: vi.fn(async () => null) };
        const auth = new AuthService(
            users as never,
            mails as never,
            store!,
        );

        const sent = await auth.generateAndSendOTP(email);
        expect(sent.otpSent).toBe(true);
        expect(sent.otp).toMatch(/^\d{6}$/);
        expect(mails.send).toHaveBeenCalledOnce();

        const otpKey = ["OTPs", email] as const;
        const stored = await store!.get<{ otp: string; signature: string }>(otpKey);
        expect(stored.value).toEqual({ otp: sent.otp, signature: sent.signature });

        const otpTtl = await redisCommand<number>("PTTL", encodeKey(otpKey));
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
        expect((await store!.get(otpKey)).value).not.toBeNull();

        await expect(
            auth.verifyOTP({
                email,
                otp: sent.otp!,
                signature: sent.signature!,
                purpose: "sign-up",
            }),
        ).resolves.toBe(true);

        expect((await store!.get(otpKey)).value).toBeNull();
        const verifiedKey = ["verified-emails", "sign-up", email] as const;
        expect((await store!.get<boolean>(verifiedKey)).value).toBe(true);
        expect(await redisCommand<number>("PTTL", encodeKey(verifiedKey)))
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
            store!,
        );

        for (let attempt = 1; attempt <= 10; attempt++) {
            const result = await auth.signInUser({
                email,
                password: "wrong-password",
                signingMethod: "credentials",
            });
            expect(result).toMatchObject({ success: false });
        }

        const loginTriesKey = ["login-tries", email] as const;
        expect((await store!.get<number>(loginTriesKey)).value).toBe(10);
        expect(await redisCommand<number>("PTTL", encodeKey(loginTriesKey)))
            .toBeGreaterThan(0);

        const blocked = await auth.signInUser({
            email,
            password,
            signingMethod: "credentials",
        });
        expect(blocked).toEqual({ success: false, tooManyTries: true });
        expect(getByEmail).toHaveBeenCalledTimes(10);

        await store!.delete(loginTriesKey);
        const signedIn = await auth.signInUser({
            email,
            password,
            signingMethod: "credentials",
        });
        expect(signedIn).toMatchObject({ success: true });
        expect((await store!.get(loginTriesKey)).value).toBeNull();
        expect(update).toHaveBeenCalledOnce();
    }, 30_000);

    it("enforces the inference quota and ignores skipped or failed inferences", async () => {
        const email = emailFor("quota");
        const max = plans[0].maxInferencesPerDay;
        const inferencesKey = ["inferences", email] as const;
        const seen: string[] = [];
        const middleware = new InferencesMiddleware(
            store!,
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

        await store!.set(inferencesKey, BigInt(max - 1));

        const lastAllowed = await app.request("/infer", { method: "POST" });
        expect(lastAllowed.status).toBe(200);
        expect((await store!.get<bigint>(inferencesKey)).value).toBe(BigInt(max));

        const blocked = await app.request("/infer", { method: "POST" });
        expect(blocked.status).toBe(429);
        expect((await store!.get<bigint>(inferencesKey)).value).toBe(BigInt(max));

        await store!.set(inferencesKey, 0n);

        expect((await app.request("/skipped", { method: "POST" })).status).toBe(200);
        expect((await app.request("/failed", { method: "POST" })).status).toBe(503);
        expect((await store!.get<bigint>(inferencesKey)).value).toBe(0n);
        expect(seen).toEqual(["infer", "skipped", "failed"]);
    }, 30_000);

    it("records traffic metrics in KV and renders them as Prometheus text", async () => {
        const latencyBefore = await store!.getMany<bigint>(
            [0.3, 0.6, 1, 1.5, 2, 3, 5, Infinity].map((range) => [
                "http_requests_latencies",
                range,
            ]),
        );
        const latencySumBefore = latencyBefore.reduce(
            (sum, entry) => sum + (entry.value ?? 0n),
            0n,
        );

        const app = new Hono();
        const middleware = new MetricsMiddleware(store!);
        const controller = new MetricsController(store!);

        app.use("*", (c, next) => middleware.collectTrafficMetrics(c, next));
        app.get(`/api/phase2-metrics/${runId}`, (c) => c.json({ ok: true }));
        app.get("/api/metrics/traffic", (c) => controller.exposeTrafficMetrics(c));

        expect((await app.request(`/api/phase2-metrics/${runId}`)).status).toBe(200);

        const metricKey = JSON.stringify([
            "total_http_requests",
            `/api/phase2-metrics/${runId}`,
            "GET",
            200,
        ]);
        expect((await store!.get<bigint>(JSON.parse(metricKey))).value).toBe(1n);

        const latencyAfter = await store!.getMany<bigint>(
            [0.3, 0.6, 1, 1.5, 2, 3, 5, Infinity].map((range) => [
                "http_requests_latencies",
                range,
            ]),
        );
        const latencySumAfter = latencyAfter.reduce(
            (sum, entry) => sum + (entry.value ?? 0n),
            0n,
        );
        expect(latencySumAfter - latencySumBefore).toBe(1n);

        const rendered = await app.request("/api/metrics/traffic");
        const text = await rendered.text();
        expect(text).toContain(
            `total_http_requests{path="/api/phase2-metrics/${runId}", method="GET", status="200"} 1`,
        );
        expect(text).toContain('http_requests_latencies_bucket{le="+Inf"}');

        const metricPaths: string[] = [];
        for await (const entry of store!.list({ prefix: ["total_http_requests"] })) {
            metricPaths.push(String(entry.key[1]));
        }
        expect(metricPaths).not.toContain("/api/metrics/traffic");
    }, 30_000);

    it("resolves Stripe customers and subscriptions from KV", async () => {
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
            store!,
        );

        await store!.set(["stripe", "customers", email], customerId);
        await store!.set(
            ["stripe", "subscriptions", customerId],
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

        await store!.delete(["stripe", "customers", email]);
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
            store!,
            {} as never,
            {} as never,
        );
        const cacheKey = ["published_agent_owner", agentId] as const;

        await expect(
            agents.updateAgentPublishingState(agentId, email, false),
        ).resolves.toBe(true);
        expect((await store!.get<string>(cacheKey)).value).toBe(email);

        await expect(
            agents.updateAgentPublishingState(agentId, email, true),
        ).resolves.toBe(true);
        expect((await store!.get(cacheKey)).value).toBeNull();

        transaction.queryObject
            .mockResolvedValueOnce({ rows: [], rowCount: 1 })
            .mockResolvedValueOnce({ rows: [], rowCount: 0 });
        await expect(
            agents.updateAgentPublishingState(agentId, email, false),
        ).resolves.toBe(false);
        expect((await store!.get(cacheKey)).value).toBeNull();
        expect(transaction.rollback).toHaveBeenCalled();
    }, 30_000);

    it("rolls inference counters into last-week history", async () => {
        const firstEmail = emailFor("reset-a");
        const secondEmail = emailFor("reset-b");
        const instructions = { clearUserInstructions: vi.fn() };
        const objectStorage = { deleteAvatars: vi.fn(async () => true) };
        const db = {
            queryObject: vi.fn(async () => ({ rows: [], rowCount: 0 })),
        };
        const tasks = new BackgroundTasksService(
            store!,
            db as never,
            instructions as never,
            objectStorage as never,
        );

        await store!.set(["inferences", firstEmail], 7n);
        await store!.set(["inferences", secondEmail], 3n);
        await store!.set(
            ["last-week-inferences", firstEmail],
            [5, 1, 0, 0, 0, 0, 0],
        );

        await tasks.handleTask({ task: "reset_users_inferences_rate_limits" });

        expect((await store!.get<bigint>(["inferences", firstEmail])).value).toBe(0n);
        expect((await store!.get<bigint>(["inferences", secondEmail])).value).toBe(0n);
        expect(
            (await store!.get<number[]>(["last-week-inferences", firstEmail])).value,
        ).toEqual([7, 5, 1, 0, 0, 0, 0]);
        expect(
            (await store!.get<number[]>(["last-week-inferences", secondEmail])).value,
        ).toEqual([3, 0, 0, 0, 0, 0, 0]);
    }, 30_000);

    it("deletes legacy user KV records atomically", async () => {
        const email = emailFor("delete");
        const customerId = `cus_${runId}`;
        const instructions = {
            clearUserInstructions: vi.fn(async () => undefined),
        };
        const objectStorage = { deleteAvatars: vi.fn(async () => true) };
        const db = {
            queryObject: vi.fn(async () => ({ rows: [], rowCount: 0 })),
        };
        const tasks = new BackgroundTasksService(
            store!,
            db as never,
            instructions as never,
            objectStorage as never,
        );

        await store!.set(["inferences", email], 12n);
        await store!.set(["last-week-inferences", email], [1, 2, 3, 4, 5, 6, 7]);
        await store!.set(["stripe", "customers", email], customerId);
        await store!.set(
            ["stripe", "subscriptions", customerId],
            { subscriptionId: `sub_${runId}`, status: "active" },
        );

        await tasks.handleTask({
            task: "delete_user_legacy",
            payload: { userEmail: email },
        });

        expect(instructions.clearUserInstructions).toHaveBeenCalledWith(email);
        expect((await store!.get(["inferences", email])).value).toBeNull();
        expect((await store!.get(["last-week-inferences", email])).value).toBeNull();
        expect((await store!.get(["stripe", "customers", email])).value).toBeNull();
        expect(
            (await store!.get(["stripe", "subscriptions", customerId])).value,
        ).toBeNull();
        expect(objectStorage.deleteAvatars).toHaveBeenCalledOnce();
    }, 30_000);
});
