import * as Sentry from "@sentry/cloudflare";
import { setErrorReporter } from "../observability/errorReporter.ts";

setErrorReporter({
    captureException(error, context) {
        Sentry.captureException(
            error,
            context as Parameters<typeof Sentry.captureException>[1],
        );
    },
});
