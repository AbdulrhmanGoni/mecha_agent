import { z } from 'zod'
import { validator } from 'hono/validator'
import schemaParser from "../../helpers/schemaParser.ts";
import {
    instructionBatchSizeErrorMessage,
    maxInstructionsPerBatch,
} from "../../constant/instructions.ts";

const instructionInputSchema = z.object({
    id: z.string(),
    prompt: z.string().optional(),
    response: z.string().optional(),
}).strict()

const updateInstructionsInputValidator = validator('json', (value, c) => {
    // Reject oversized batches before schema parsing so the client gets a
    // clear payload-too-large response instead of a generic validation error.
    if (Array.isArray(value) && value.length > maxInstructionsPerBatch) {
        return c.json(
            { error: instructionBatchSizeErrorMessage(value.length, "update") },
            413,
        );
    }

    const updateInstructionsInputSchema = z
        .array(instructionInputSchema)
        .nonempty("Specify at least one instruction to update it");

    return schemaParser(
        c,
        updateInstructionsInputSchema,
        value
    )
})

export default updateInstructionsInputValidator;
