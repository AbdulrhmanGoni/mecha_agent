import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import process from "node:process";
import { z } from "zod";

const envFile = "docker/.env.development";

if (existsSync(envFile)) {
    process.loadEnvFile(envFile);
}

const envSchema = z.object({
    DB_HOST: z.string().default("127.0.0.1"),
    DB_PORT: z.coerce.number().default(5432),
    DB_NAME: z.string().default("mecha_agent"),
    DB_USERNAME: z.string().default("localdev"),
    DB_PASSWORD: z.string().default("localdev-pass"),
    DB_REQUIRE_SSL_MODE: z.string().optional(),
});

const env = envSchema.parse(process.env);
const sslMode = env.DB_REQUIRE_SSL_MODE === "true" ? "require" : "disable";
const databaseUrl = process.env.DATABASE_URL ??
    `postgres://${encodeURIComponent(env.DB_USERNAME)}:${
        encodeURIComponent(env.DB_PASSWORD)
    }@${env.DB_HOST}:${env.DB_PORT}/${env.DB_NAME}?sslmode=${sslMode}`;

const dbmate = process.platform === "win32"
    ? "dbmate.cmd"
    : "./node_modules/.bin/dbmate";

const result = spawnSync(
    dbmate,
    ["--url", databaseUrl, ...process.argv.slice(2)],
    { stdio: "inherit" },
);

if (result.error) {
    throw result.error;
}

process.exit(result.status ?? 1);
