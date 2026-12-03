export type ErrorContext = {
    user?: { email?: string };
    extra?: Record<string, unknown>;
    [key: string]: unknown;
};

export interface ErrorReporter {
    captureException(error: unknown, context?: ErrorContext): void;
}

const consoleReporter: ErrorReporter = {
    captureException(error, context) {
        console.error(error, context);
    },
};

let reporter: ErrorReporter = consoleReporter;

export function setErrorReporter(nextReporter: ErrorReporter): void {
    reporter = nextReporter;
}

export function captureException(
    error: unknown,
    context?: ErrorContext,
): void {
    try {
        reporter.captureException(error, context);
    } catch (reporterError) {
        console.error("Failed to report an error:", reporterError);
    }
}
