import { describe, expect, it } from "vitest";
import { app } from "../../src/worker/app.ts";

describe("Phase 0 worker", () => {
  it("responds to the health check", async () => {
    const response = await app.request("/health-check", undefined, {});
    const body = (await response.json()) as { status: string; runtime: string };

    expect(response.status).toBe(200);
    expect(body.status).toBe("ok");
    expect(body.runtime).toBe("cloudflare-workers");
  });

  it("lists the spike endpoints", async () => {
    const response = await app.request("/spike", undefined, {});
    const body = (await response.json()) as {
      endpoints: Record<string, string>;
      configured: Record<string, boolean>;
    };

    expect(response.status).toBe(200);
    expect(body.endpoints.postgres).toBe("/spike/postgres");
    expect(body.endpoints.all).toBe("/spike/all");
    expect(body.configured).toHaveProperty("hyperdrive");
  });

  it("returns a clear error when Hyperdrive is not configured", async () => {
    const response = await app.request("/spike/postgres", undefined, {});
    const body = (await response.json()) as { ok: boolean; error: string };

    expect(response.status).toBe(200);
    expect(body.ok).toBe(false);
    expect(body.error).toContain("HYPERDRIVE");
  });
});
