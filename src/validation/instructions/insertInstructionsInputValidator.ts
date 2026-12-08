import { z } from 'zod';
import { validator } from 'hono/validator';
import schemaParser from "../../helpers/schemaParser.ts";
import {
    instructionBatchSizeErrorMessage,
    maxInstructionsPerBatch,
} from "../../constant/instructions.ts";

const instructionInputSchema = z.object({
    prompt: z.string(),
    response: z.string(),
}).strict()

const insertInstructionsInputValidator = validator('json', (value, c) => {
    // Reject oversized batches before schema parsing so the client gets a
    // clear payload-too-large response instead of a generic validation error.
    if (Array.isArray(value) && value.length > maxInstructionsPerBatch) {
        return c.json(
            { error: instructionBatchSizeErrorMessage(value.length, "insert") },
            413,
        );
    }

    const insertInstructionsInputSchema = z
        .array(instructionInputSchema)
        .nonempty("Add at least one instruction to insert");

    return schemaParser<typeof instructionInputSchema.shape>(
        c,
        insertInstructionsInputSchema,
        value
    )
})

export default insertInstructionsInputValidator;
