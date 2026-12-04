/**
 * Maximum number of instructions accepted by a single insert request.
 *
 * Every instruction in a batch is embedded one by one and upserted to Qdrant
 * before the HTTP response is returned, so an unbounded batch can exceed the
 * Worker CPU/time limits and the embedding provider's rate limits. The limit is
 * enforced by the request validator and again by `VectorDatabaseService`.
 */
export const maxInstructionsPerInsert = 20;

export function instructionBatchSizeErrorMessage(instructionCount: number) {
    return `You can insert at most ${maxInstructionsPerInsert} instructions per request, but ${instructionCount} were provided`;
}
