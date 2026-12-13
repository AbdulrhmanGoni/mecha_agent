import { z, ZodRawShape } from "zod";
import { Context } from "hono";

export default function schemaParser<SchemaT extends ZodRawShape, ValuesT = string>(
    c: Context,
    schema:
        | z.ZodObject<SchemaT, z.core.$ZodObjectConfig>
        | z.ZodArray<z.ZodObject<SchemaT, z.core.$ZodObjectConfig> | z.ZodString>,
    value: Record<string, ValuesT> | Record<string, ValuesT>[],
    errorMessageFormatter?: (message: string, issues: z.ZodIssue) => string
) {
    const parsed = schema.safeParse(value)
    if (!parsed.success) {
        const errorMessage = parsed.error.issues.reduce(
            errorMessageFormatter ? errorMessageFormatter :
                (message, issues) => (
                    `${message} ${issues.path.length ? `'${issues.path.join(".")}' field: ` : ""}${issues.message}\n`
                ),
            ""
        );
        return c.json({ error: errorMessage, code: "validation_failed" }, 400)
    }

    return parsed.data
};
