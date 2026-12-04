import { describe, expect, it } from "vitest";
import { app } from "../../src/worker/app.ts";

describe("Worker health check", () => {
  it("responds to the health check", async () => {
    const response = await app.request("/health-check", undefined, {});
    const body = (await response.json()) as { status: string; runtime: string };

    expect(response.status).toBe(200);
    expect(body.status).toBe("ok");
    expect(body.runtime).toBe("cloudflare-workers");
  });
});
