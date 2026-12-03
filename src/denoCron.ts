import { scheduledBackgroundTaskMessages } from "./constant/backgroundTasks.ts";
import { createQStashClient } from "./configurations/qStashClient.ts";

const qStashClient = createQStashClient();

for (const message of scheduledBackgroundTaskMessages) {
    Deno.cron(message.task, "0 0 * * *", () => {
        void qStashClient.enqueue("background-tasks", message);
    });
}
