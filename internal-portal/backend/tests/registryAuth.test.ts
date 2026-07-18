import Fastify from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { requireRegistryApiKey } from "../src/routes/registryAuth.js";

describe("requireRegistryApiKey", () => {
  const originalKey = process.env.REGISTRY_API_KEY;

  beforeEach(() => {
    process.env.REGISTRY_API_KEY = "correct-key";
  });

  afterEach(() => {
    process.env.REGISTRY_API_KEY = originalKey;
  });

  function buildApp() {
    const app = Fastify();
    app.get("/protected", { preHandler: requireRegistryApiKey }, async () => ({ ok: true }));
    return app;
  }

  it("rejects a missing X-API-Key header", async () => {
    const app = buildApp();
    const res = await app.inject({ method: "GET", url: "/protected" });
    expect(res.statusCode).toBe(401);
  });

  it("rejects a wrong X-API-Key", async () => {
    const app = buildApp();
    const res = await app.inject({ method: "GET", url: "/protected", headers: { "x-api-key": "wrong" } });
    expect(res.statusCode).toBe(401);
  });

  it("accepts the correct X-API-Key", async () => {
    const app = buildApp();
    const res = await app.inject({ method: "GET", url: "/protected", headers: { "x-api-key": "correct-key" } });
    expect(res.statusCode).toBe(200);
  });

  it("returns 500 when REGISTRY_API_KEY is not configured server-side", async () => {
    delete process.env.REGISTRY_API_KEY;
    const app = buildApp();
    const res = await app.inject({ method: "GET", url: "/protected", headers: { "x-api-key": "anything" } });
    expect(res.statusCode).toBe(500);
  });
});
