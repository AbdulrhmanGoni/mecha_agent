import { spawn, type ChildProcess } from "node:child_process";
import net from "node:net";
import process from "node:process";
import { setTimeout as sleep } from "node:timers/promises";

const composeFile = "docker/docker-compose-test.yml";
const services = [
    "testing_database",
    "testing_vector_database",
    "testing_redis",
    "testing_redis_rest",
];

let startedServices = false;
let workerProcess: ChildProcess | undefined;
let workerOutput: string[] = [];

function run(
    command: string,
    args: string[],
    options: { cwd?: string; env?: NodeJS.ProcessEnv } = {},
): Promise<void> {
    return new Promise((resolve, reject) => {
        const child = spawn(command, args, {
            cwd: options.cwd ?? process.cwd(),
            env: options.env ?? process.env,
            stdio: "inherit",
        });

        child.once("error", reject);
        child.once("exit", (code) => {
            if (code === 0) {
                resolve();
                return;
            }

            reject(
                new Error(
                    `'${command} ${args.join(" ")}' exited with code ${code}`,
                ),
            );
        });
    });
}

async function isPortOpen(port: number): Promise<boolean> {
    return await new Promise<boolean>((resolve) => {
        const socket = net.createConnection({
            host: "127.0.0.1",
            port,
        });

        socket.once("connect", () => {
            socket.destroy();
            resolve(true);
        });
        socket.once("error", () => {
            socket.destroy();
            resolve(false);
        });
    });
}

async function assertPortFree(port: number): Promise<void> {
    if (await isPortOpen(port)) {
        throw new Error(
            `Port ${port} is already in use. Stop the running process before running the e2e suite.`,
        );
    }
}

async function waitForPort(port: number, timeoutMs = 90_000): Promise<void> {
    const deadline = Date.now() + timeoutMs;

    while (Date.now() < deadline) {
        if (await isPortOpen(port)) {
            return;
        }

        await sleep(500);
    }

    throw new Error(`Timed out waiting for 127.0.0.1:${port}`);
}

async function waitForHttp(url: string, timeoutMs = 90_000): Promise<void> {
    const deadline = Date.now() + timeoutMs;

    while (Date.now() < deadline) {
        try {
            const response = await fetch(url);
            await response.arrayBuffer();

            // Any HTTP response means the service is accepting connections.
            if (response.status < 500) {
                return;
            }
        } catch {
            // The service is not up yet.
        }

        await sleep(500);
    }

    throw new Error(`Timed out waiting for ${url}`);
}

async function runMigrations(): Promise<void> {
    const databaseUrl = process.env.DATABASE_URL;

    if (!databaseUrl) {
        throw new Error(
            "DATABASE_URL is required for the e2e suite. Run 'pnpm run test:e2e'.",
        );
    }

    for (let attempt = 1; attempt <= 5; attempt++) {
        try {
            await run("./node_modules/.bin/dbmate", [
                "--url",
                databaseUrl,
                "--no-dump-schema",
                "up",
            ]);
            return;
        } catch (error) {
            if (attempt === 5) {
                throw error;
            }

            console.warn(
                `Database migration attempt ${attempt} failed; retrying...`,
            );
            await sleep(1_000);
        }
    }
}

function recordWorkerOutput(chunk: Buffer): void {
    workerOutput.push(chunk.toString());
    workerOutput = workerOutput.slice(-100);
}

async function startWorker(): Promise<void> {
    const wranglerBin = process.platform === "win32"
        ? "wrangler.cmd"
        : "./node_modules/.bin/wrangler";
    const wrangler = spawn(
        wranglerBin,
        [
            "dev",
            "--env",
            "testing",
            "--port",
            "8787",
            "--show-interactive-dev-session=false",
            "--log-level",
            "warn",
        ],
        {
            cwd: process.cwd(),
            env: process.env,
            stdio: ["ignore", "pipe", "pipe"],
            // Put Wrangler and its workerd children in their own process
            // group so teardown can terminate all of them together.
            detached: process.platform !== "win32",
        },
    );

    workerProcess = wrangler;
    workerOutput = [];
    wrangler.stdout?.on("data", recordWorkerOutput);
    wrangler.stderr?.on("data", recordWorkerOutput);

    let ready = false;

    const exitedEarly = new Promise<never>((_, reject) => {
        wrangler.once("exit", (code) => {
            const message =
                `wrangler dev exited with code ${code}\n${workerOutput.join("")}`;

            if (ready) {
                console.error(message);
                return;
            }

            reject(new Error(message));
        });
    });

    // Keep late exits (during teardown) from surfacing as unhandled
    // rejections; `Promise.race` still observes failures during startup.
    void exitedEarly.catch(() => undefined);

    try {
        await Promise.race([
            waitForHttp("http://127.0.0.1:8787/health-check", 120_000),
            exitedEarly,
        ]);
        ready = true;
    } catch (error) {
        ready = true;
        throw error;
    }
}

async function stopWorker(): Promise<void> {
    const worker = workerProcess;

    if (!worker || worker.exitCode !== null || !worker.pid) {
        return;
    }

    const signalGroup = (signal: NodeJS.Signals) => {
        try {
            process.kill(-worker.pid!, signal);
        } catch {
            worker.kill(signal);
        }
    };

    signalGroup("SIGTERM");

    for (let attempt = 0; attempt < 20; attempt++) {
        if (worker.exitCode !== null) {
            worker.stdout?.destroy();
            worker.stderr?.destroy();
            return;
        }

        await sleep(250);
    }

    signalGroup("SIGKILL");
    worker.stdout?.destroy();
    worker.stderr?.destroy();
}

export async function setup(): Promise<void> {
    try {
        if (process.env.E2E_SKIP_SERVICES !== "true") {
            startedServices = true;

            await run("docker", [
                "compose",
                "-f",
                composeFile,
                "up",
                "-d",
                ...services,
            ]);

            await Promise.all([
                waitForPort(10002),
                waitForHttp("http://127.0.0.1:10003/readyz"),
                waitForHttp("http://127.0.0.1:8078/"),
            ]);
        }

        await runMigrations();
        await assertPortFree(8787);
        await startWorker();
    } catch (error) {
        await stopWorker();

        if (startedServices && process.env.E2E_KEEP_SERVICES !== "true") {
            await run("docker", [
                "compose",
                "-f",
                composeFile,
                "down",
            ]).catch(() => undefined);
        }

        throw error;
    }
}

export async function teardown(): Promise<void> {
    await stopWorker();

    if (startedServices && process.env.E2E_KEEP_SERVICES !== "true") {
        await run("docker", [
            "compose",
            "-f",
            composeFile,
            "down",
        ]);
    }
}
