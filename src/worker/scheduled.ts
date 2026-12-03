import { scheduledBackgroundTaskMessages } from "../constant/backgroundTasks.ts";
import { createQStashClient } from "../configurations/qStashClient.ts";
import type { WorkerEnv } from "./env.ts";
import { initializeWorkerEnv } from "./runtime/env.ts";

export async function runScheduledTasks(env: WorkerEnv): Promise<void> {
    initializeWorkerEnv(env);

    const qStashClient = createQStashClient();

    await Promise.all(
        scheduledBackgroundTaskMessages.map((message) =>
            qStashClient.enqueue("background-tasks", message)
        ),
    );
}
