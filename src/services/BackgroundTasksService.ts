import type { DatabaseClient, KVStore } from "../runtime/contracts.ts";
import { InstructionsService } from "./InstructionsService.ts";
import performanceInSeconds from "../helpers/performanceInSeconds.ts";
import { ObjectStorageService } from "./ObjectStorageService.ts";
import { captureException } from "../observability/errorReporter.ts";

export class BackgroundTasksService {
    constructor(
        private readonly kvStoreClient: KVStore,
        private readonly dbClient: DatabaseClient,
        private readonly instructionsService: InstructionsService,
        private readonly objectStorageService: ObjectStorageService,
    ) { }

    public async handleTask(msg: BackgroundTaskMessage): Promise<void> {
        console.log(`"${msg.task}" task started 🚀`);
        const taskStartTime = performance.now();

        try {
            switch (msg.task) {
                case "delete_expired_anonymous_chats":
                    await this.cleanExpiredAnonymousChats();
                    break;

                case "reset_users_inferences_rate_limits":
                    await this.resetUsersInferencesRateLimits();
                    break;

                case "delete_dataset_instructions":
                    await this.instructionsService.clearDatasetInstructions(
                        msg.payload.datasetId,
                        msg.payload.userEmail,
                    );
                    break;

                case "delete_avatars_from_object_storage":
                    await this.deleteAvatarsFromObjectStorage();
                    break;

                case "delete_user_legacy":
                    await this.deleteUserLegacy(msg.payload.userEmail);
                    break;

                default:
                    console.warn(
                        new Date().toISOString(),
                        `Unknown message enqueued: ${JSON.stringify(msg)}`,
                    );
                    return;
            }

            console.log(
                `"${msg.task}" task completed successfully in ${performanceInSeconds(taskStartTime)} ✅`,
            );
        } catch (error) {
            console.log(`"${msg.task}" task failed to complete ❌`);
            captureException(error, {
                extra: {
                    backgroundTask: {
                        name: msg.task,
                        message: `Error occurred during execution of background task "${msg.task}".`,
                    },
                },
            });
            throw error;
        }
    }

    private async cleanExpiredAnonymousChats() {
        await this.dbClient.queryObject(`DELETE FROM anonymous_chats WHERE (last_interaction + INTERVAL '1 day') < NOW()`)
    }

    private async resetUsersInferencesRateLimits() {
        for await (const record of this.kvStoreClient.list<bigint>({ prefix: ["inferences"] })) {
            await this.setLastWeekInferencesRecording(record.key[1] as string, record.value)
            await this.kvStoreClient.set(record.key, 0n)
        }
    }

    private async deleteAvatarsFromObjectStorage() {
        const { rows } = await this.dbClient.queryObject<{ id: string }>(
            'SELECT id FROM deleted_agents_avatars'
        )

        const avatars = rows.map(row => row.id)

        const success = await this.objectStorageService.deleteAvatars(avatars)
        if (success) {
            await this.dbClient.queryObject(
                'DELETE FROM deleted_agents_avatars WHERE id = ANY($1)', [avatars]
            )
        }
    }

    private async setLastWeekInferencesRecording(userEmail: string, todayValue: bigint) {
        const inferencesRecordKey = ["last-week-inferences", userEmail]
        const record = await this.kvStoreClient.get<number[]>(inferencesRecordKey)
        if (record.value) {
            record.value.pop()
            record.value.unshift(Number(todayValue))
            await this.kvStoreClient.set(inferencesRecordKey, record.value)
        } else {
            await this.kvStoreClient.set(inferencesRecordKey, [Number(todayValue), 0, 0, 0, 0, 0, 0])
        }
    }

    private async deleteUserLegacy(userEmail: string) {
        await this.instructionsService.clearUserInstructions(userEmail);
        const dOp = this.kvStoreClient.atomic()
            .delete(["last-week-inferences", userEmail])
            .delete(["inferences", userEmail])

        const customerRecord = await this.kvStoreClient.get<string>(["stripe", "customers", userEmail])
        if (customerRecord.value) {
            dOp.delete(["stripe", "customers", userEmail])
                .delete(["stripe", "subscriptions", customerRecord.value])
        }

        await dOp.commit()
        await this.deleteAvatarsFromObjectStorage()
    }
}
