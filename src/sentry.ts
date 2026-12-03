import * as Sentry from "sentry";
import parsedEnvVariables from "./configurations/parseEnvironmentVariables.ts";
import { setErrorReporter } from "./observability/errorReporter.ts";

Sentry.init({
    dsn: parsedEnvVariables.SENTRY_DSN,
});

setErrorReporter({
    captureException(error, context) {
        Sentry.captureException(
            error,
            context as Parameters<typeof Sentry.captureException>[1],
        );
    },
});

export default Sentry;
