import { describe, expect, it, vi } from "vitest";
import { WorkerRequestLifecycle } from "../../src/worker/runtime/lifecycle.ts";
import { runScheduledTasks } from "../../src/worker/scheduled.ts";
import type { WorkerEnv } from "../../src/worker/env.ts";
import type { DatabaseClient } from "../../src/runtime/contracts.ts";

describe("Worker safety boundaries", () => {
    it("waits for deferred stream work before closing the request database", async () => {
        const lifecycle = new WorkerRequestLifecycle();
        const events: string[] = [];
        let finishCompletion!: () => void;
        const completion = new Promise<void>((resolve) => {
            finishCompletion = resolve;
        });
        const databaseClient = {
            async end() {
                events.push("database-closed");
            },
        } as DatabaseClient;

        lifecycle.setDatabaseClient(databaseClient);
        lifecycle.defer(completion);

        const closing = lifecycle.close();
        expect(events).toEqual([]);

        finishCompletion();
        await closing;

        expect(events).toEqual(["database-closed"]);
    });

    it("fails the scheduled invocation when QStash rejects an enqueue", async () => {
        const qStashClient = {
            enqueue: vi.fn()
                .mockResolvedValueOnce(true)
                .mockResolvedValueOnce(false),
        };
        const env = {
            ENVIRONMENT: "development",
            HYPERDRIVE: {
                connectionString:
                    "postgres://worker:worker@localhost:5432/mecha_agent",
            },
            VECTOR_DB_HOST: "localhost",
        } as WorkerEnv;

        await expect(runScheduledTasks(env, qStashClient as never))
            .rejects.toThrow("Failed to enqueue");
        expect(qStashClient.enqueue).toHaveBeenCalledTimes(2);
    });
});
