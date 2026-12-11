import parsedEnvVariables from "../configurations/parseEnvironmentVariables.ts";
import template from "../constant/html-mails-templates/oneTimePasswordMailTemplate.min.ts";

/**
 * Renders the bundled OTP mail template for the current environment.
 *
 * The bundled template keeps its `{APP_URL}` placeholder; the public client
 * origin is substituted at send time so one committed template can serve every
 * environment. When `CLIENT_URL` is unset the placeholder is left untouched.
 */
export default function createOneTimePasswordMail(otp: string) {
    // Trim trailing slashes so the template's `{APP_URL}/path` links do not
    // double up when the binding is configured with a trailing slash.
    const clientUrl = parsedEnvVariables.CLIENT_URL?.replace(/\/+$/, "");
    const mailTemplate = clientUrl
        ? template.replaceAll("{APP_URL}", clientUrl)
        : template;

    return mailTemplate.replace("${OTP}", otp)
};
