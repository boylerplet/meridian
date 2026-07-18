import Fastify from "fastify";
import { describe, expect, it } from "vitest";

import { registerTenantRoutes } from "../src/routes/tenants.js";
import { FakePool, pgError } from "./fakePool.js";

function buildApp(pool: FakePool) {
  const app = Fastify();
  registerTenantRoutes(app, pool as any);
  return app;
}

describe("tenants routes", () => {
  it("GET /api/tenants returns active tenants only by default", async () => {
    const pool = new FakePool([[{ id: "t-1", name: "Assam Tea", slug: "assam-tea", deactivated_at: null }]]);
    const app = buildApp(pool);

    const res = await app.inject({ method: "GET", url: "/api/tenants" });
    expect(res.statusCode).toBe(200);
    expect(pool.calls[0].text).toMatch(/WHERE deactivated_at IS NULL/);
  });

  it("GET /api/tenants?include_inactive=true skips the active filter", async () => {
    const pool = new FakePool([[]]);
    const app = buildApp(pool);

    await app.inject({ method: "GET", url: "/api/tenants?include_inactive=true" });
    expect(pool.calls[0].text).not.toMatch(/WHERE/);
  });

  it("POST /api/tenants rejects missing name", async () => {
    const pool = new FakePool([]);
    const app = buildApp(pool);

    const res = await app.inject({ method: "POST", url: "/api/tenants", payload: { slug: "no-name" } });
    expect(res.statusCode).toBe(400);
  });

  it("POST /api/tenants rejects an invalid slug", async () => {
    const pool = new FakePool([]);
    const app = buildApp(pool);

    const res = await app.inject({ method: "POST", url: "/api/tenants", payload: { name: "X", slug: "Not Valid!" } });
    expect(res.statusCode).toBe(400);
  });

  it("POST /api/tenants creates and returns 201", async () => {
    const pool = new FakePool([[{ id: "t-1", name: "Assam Tea", slug: "assam-tea", deactivated_at: null }]]);
    const app = buildApp(pool);

    const res = await app.inject({ method: "POST", url: "/api/tenants", payload: { name: "Assam Tea", slug: "assam-tea" } });
    expect(res.statusCode).toBe(201);
    expect(res.json().slug).toBe("assam-tea");
  });

  it("POST /api/tenants maps a duplicate-slug DB error to 409", async () => {
    const pool = new FakePool([], [pgError("23505")]);
    const app = buildApp(pool);

    const res = await app.inject({ method: "POST", url: "/api/tenants", payload: { name: "X", slug: "dupe" } });
    expect(res.statusCode).toBe(409);
  });

  it("GET /api/tenants/:id returns 404 when not found", async () => {
    const pool = new FakePool([[]]);
    const app = buildApp(pool);

    const res = await app.inject({ method: "GET", url: "/api/tenants/missing-id" });
    expect(res.statusCode).toBe(404);
  });

  it("DELETE /api/tenants/:id soft-deletes via deactivated_at, not a real DELETE", async () => {
    const pool = new FakePool([[{ id: "t-1", deactivated_at: "2026-07-14T00:00:00Z" }]]);
    const app = buildApp(pool);

    const res = await app.inject({ method: "DELETE", url: "/api/tenants/t-1" });
    expect(res.statusCode).toBe(200);
    expect(pool.calls[0].text).toMatch(/UPDATE tenants SET deactivated_at = now\(\)/);
  });

  it("PATCH /api/tenants/:id with no fields returns 400", async () => {
    const pool = new FakePool([]);
    const app = buildApp(pool);

    const res = await app.inject({ method: "PATCH", url: "/api/tenants/t-1", payload: {} });
    expect(res.statusCode).toBe(400);
  });
});
