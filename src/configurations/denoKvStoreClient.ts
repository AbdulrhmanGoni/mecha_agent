import { DenoKvStore } from "../runtime/denoKv.ts";
import parsedEnvVariables from "./parseEnvironmentVariables.ts";

const kv = await Deno.openKv(
    parsedEnvVariables.ENVIRONMENT === "testing" ? ":memory:" : undefined,
);

export const kvStoreClient = new DenoKvStore(kv);

if (parsedEnvVariables.ENVIRONMENT === "development") {
    // For more details, see: https://jsr.io/@denokv-gui-client/bridge-server
    const { openBridgeServerInDeno } = await import(
        "@denokv-gui-client/bridge-server"
    );
    openBridgeServerInDeno(kv, {
        port: 8989,
        authToken: "@denokv-gui-client/bridge-server",
    });
}
