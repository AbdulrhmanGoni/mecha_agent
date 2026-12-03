import z from "zod";

export function parseEnvironmentVariables<
    T extends z.ZodObject<z.ZodRawShape, z.UnknownKeysParam, z.ZodTypeAny>,
>(
    schema: T,
    source: Record<string, string | undefined>,
): z.infer<T> {
    const vars: Record<string, string | undefined> = {};

    for (const key in schema.shape) {
        const value = source[key];
        // Treat an empty value the same as an unset variable so optional
        // fields fall back to their defaults instead of becoming "" or 0.
        vars[key] = value === "" ? undefined : value;
    }

    return schema.parse(vars);
}
