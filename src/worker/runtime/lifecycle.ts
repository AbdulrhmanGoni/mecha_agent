import type { DatabaseClient } from "../../runtime/contracts.ts";

/**
 * Owns resources and asynchronous work created while serving one Worker request.
 * The DB connection stays open until any streamed chat completion callbacks finish.
 */
export class WorkerRequestLifecycle {
    private readonly pending = new Set<Promise<void>>();
    private databaseClient?: DatabaseClient;
    private closePromise?: Promise<void>;

    setDatabaseClient(databaseClient: DatabaseClient): void {
        this.databaseClient = databaseClient;
    }

    defer(completion: Promise<void>): void {
        if (this.closePromise) {
            throw new Error("Cannot add request work after lifecycle close has started");
        }

        this.pending.add(completion);
        void completion.then(
            () => this.pending.delete(completion),
            (error) => {
                this.pending.delete(completion);
                console.error("Deferred Worker request task failed:", error);
            },
        );
    }

    close(): Promise<void> {
        this.closePromise ??= this.closeWhenSettled();
        return this.closePromise;
    }

    private async closeWhenSettled(): Promise<void> {
        while (this.pending.size > 0) {
            await Promise.allSettled([...this.pending]);
        }

        await this.databaseClient?.end?.();
    }
}
