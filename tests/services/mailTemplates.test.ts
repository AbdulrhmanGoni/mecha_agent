import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
    bundleHtmlMailsTemplates,
    formatGeneratedMailTemplateModule,
} from "../../scripts/bundleHtmlMailsTemplates.ts";
import createOneTimePasswordMail from "../../src/helpers/createOneTimePasswordMail.ts";
import {
    initializeEnvVariables,
    resetEnvVariablesForTests,
} from "../../src/configurations/parseEnvironmentVariables.ts";

const generatedTemplateModulePath = resolve(
    process.cwd(),
    "src/constant/html-mails-templates/oneTimePasswordMailTemplate.min.ts",
);

const baseEnvironment = {
    ENVIRONMENT: "testing",
    DB_HOST: "localhost",
    DB_NAME: "mecha_agent",
    DB_USERNAME: "mecha_agent",
    DB_PASSWORD: "mecha_agent",
    VECTOR_DB_HOST: "localhost",
    JWT_SECRET_KEY: "services-test-secret",
};

afterEach(() => resetEnvVariablesForTests());

describe("OTP mail template bundling", () => {
    it("keeps the committed generated module in sync with the source template", async () => {
        const { minified } = await bundleHtmlMailsTemplates();
        const committed = await readFile(generatedTemplateModulePath, "utf8");

        expect(committed).toBe(formatGeneratedMailTemplateModule(minified));
    }, 30_000);

    it("keeps environment-specific values out of the bundled template", async () => {
        const { minified } = await bundleHtmlMailsTemplates();

        expect(minified).toContain("href={APP_URL}/terms-and-conditions");
        expect(minified).toContain("href={APP_URL}/privacy");
        expect(minified).not.toContain("mecha-agent.netlify.app");
        expect(minified).toContain("data:image/webp;base64,");
        expect(minified).toContain("${OTP}");
    }, 30_000);

    it("substitutes the OTP and the client URL at send time", () => {
        initializeEnvVariables({
            ...baseEnvironment,
            CLIENT_URL: "https://client.example.com",
        });

        const mail = createOneTimePasswordMail("123456");

        expect(mail).toContain("123456");
        expect(mail).not.toContain("${OTP}");
        expect(mail).toContain("https://client.example.com/terms-and-conditions");
        expect(mail).not.toContain("{APP_URL}");
    });

    it("normalizes a trailing slash in CLIENT_URL", () => {
        initializeEnvVariables({
            ...baseEnvironment,
            CLIENT_URL: "https://client.example.com/",
        });

        const mail = createOneTimePasswordMail("999999");

        expect(mail).toContain("https://client.example.com/terms-and-conditions");
        expect(mail).not.toContain("example.com//terms-and-conditions");
    });

    it("leaves the placeholder untouched when CLIENT_URL is not configured", () => {
        initializeEnvVariables({ ...baseEnvironment });

        const mail = createOneTimePasswordMail("654321");

        expect(mail).toContain("654321");
        expect(mail).not.toContain("${OTP}");
        expect(mail).toContain("{APP_URL}/privacy");
    });
});
