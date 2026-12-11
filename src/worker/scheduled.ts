import { scheduledBackgroundTaskMessages } from "../constant/backgroundTasks.ts";
import { createQStashClient } from "../configurations/qStashClient.ts";
import type { WorkerEnv } from "./env.ts";
import { initializeWorkerEnv } from "./runtime/env.ts";

export async function runScheduledTasks(
    env: WorkerEnv,
    qStashClientOverride?: ReturnType<typeof createQStashClient>,
): Promise<void> {
    initializeWorkerEnv(env);
    const qStashClient = qStashClientOverride ?? createQStashClient();

    const results = await Promise.all(
        scheduledBackgroundTaskMessages.map((message) =>
            qStashClient.enqueue("background-tasks", message)
        ),
    );

    if (results.some((result) => !result)) {
        throw new Error("Failed to enqueue one or more scheduled background tasks");
    }
}
