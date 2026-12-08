/**
 * Maximum number of instructions accepted by a single insert or update request.
 *
 * Every instruction in a batch is embedded one by one and upserted to Qdrant
 * before the HTTP response is returned, so an unbounded batch can exceed the
 * Worker CPU/time limits and the embedding provider's rate limits. The limit is
 * enforced by the request validators and again by `VectorDatabaseService`.
 */
export const maxInstructionsPerBatch = 20;

export function instructionBatchSizeErrorMessage(
    instructionCount: number,
    action: "insert" | "update" = "insert",
) {
    return `You can ${action} at most ${maxInstructionsPerBatch} instructions per request, but ${instructionCount} were provided`;
}
