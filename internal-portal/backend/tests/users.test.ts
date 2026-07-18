import Fastify from "fastify";
import { describe, expect, it } from "vitest";

import { registerUserRoutes } from "../src/routes/users.js";
import { FakePool, pgError } from "./fakePool.js";

function buildApp(pool: FakePool) {
  const app = Fastify();
  registerUserRoutes(app, pool as any);
  return app;
}

describe("users routes", () => {
  it("POST /api/users requires tenant_id for non-platform_admin roles", async () => {
    const pool = new FakePool([]);
    const app = buildApp(pool);

    const res = await app.inject({
      method: "POST",
      url: "/api/users",
      payload: { idp_subject: "kc-1", email: "a@b.com", display_name: "A", role: "site_manager" },
    });
    expect(res.statusCode).toBe(400);
  });

  it("POST /api/users allows platform_admin with no tenant_id", async () => {
    const pool = new FakePool([
      [{ id: "u-1", idp_subject: "kc-1", tenant_id: null, email: "a@b.com", display_name: "A", role: "platform_admin" }],
    ]);
    const app = buildApp(pool);

    const res = await app.inject({
      method: "POST",
      url: "/api/users",
      payload: { idp_subject: "kc-1", email: "a@b.com", display_name: "A", role: "platform_admin" },
    });
    expect(res.statusCode).toBe(201);
  });

  it("POST /api/users maps a duplicate idp_subject to 409", async () => {
    const pool = new FakePool([], [pgError("23505")]);
    const app = buildApp(pool);

    const res = await app.inject({
      method: "POST",
      url: "/api/users",
      payload: { idp_subject: "dupe", tenant_id: "11111111-1111-1111-1111-111111111111", email: "a@b.com", display_name: "A", role: "site_manager" },
    });
    expect(res.statusCode).toBe(409);
  });

  it("GET /api/users?tenant_id=... filters by tenant", async () => {
    const pool = new FakePool([[]]);
    const app = buildApp(pool);

    await app.inject({ method: "GET", url: "/api/users?tenant_id=11111111-1111-1111-1111-111111111111" });
    expect(pool.calls[0].text).toMatch(/WHERE tenant_id = \$1/);
  });

  it("DELETE /api/users/:id soft-deletes", async () => {
    const pool = new FakePool([[{ id: "u-1", deactivated_at: "2026-07-14T00:00:00Z" }]]);
    const app = buildApp(pool);

    const res = await app.inject({ method: "DELETE", url: "/api/users/u-1" });
    expect(res.statusCode).toBe(200);
    expect(pool.calls[0].text).toMatch(/UPDATE users SET deactivated_at = now\(\)/);
  });

  it("POST /api/users/:id/grants rejects zero scope columns", async () => {
    const pool = new FakePool([]);
    const app = buildApp(pool);

    const res = await app.inject({ method: "POST", url: "/api/users/u-1/grants", payload: {} });
    expect(res.statusCode).toBe(400);
  });

  it("POST /api/users/:id/grants rejects two scope columns", async () => {
    const pool = new FakePool([]);
    const app = buildApp(pool);

    const res = await app.inject({
      method: "POST",
      url: "/api/users/u-1/grants",
      payload: {
        region_scope_id: "11111111-1111-1111-1111-111111111111",
        site_scope_id: "22222222-2222-2222-2222-222222222222",
      },
    });
    expect(res.statusCode).toBe(400);
  });

  it("POST /api/users/:id/grants accepts exactly one scope column", async () => {
    const pool = new FakePool([
      [{ id: "g-1", user_id: "u-1", tenant_scope_id: null, region_scope_id: null, site_scope_id: "22222222-2222-2222-2222-222222222222" }],
    ]);
    const app = buildApp(pool);

    const res = await app.inject({
      method: "POST",
      url: "/api/users/u-1/grants",
      payload: { site_scope_id: "22222222-2222-2222-2222-222222222222" },
    });
    expect(res.statusCode).toBe(201);
  });

  it("DELETE /api/grants/:id removes the grant", async () => {
    const pool = new FakePool([[{ id: "g-1" }]]);
    const app = buildApp(pool);

    const res = await app.inject({ method: "DELETE", url: "/api/grants/g-1" });
    expect(res.statusCode).toBe(200);
    expect(pool.calls[0].text).toMatch(/DELETE FROM user_grants/);
  });

  it("DELETE /api/grants/:id returns 404 when not found", async () => {
    const pool = new FakePool([[]]);
    const app = buildApp(pool);

    const res = await app.inject({ method: "DELETE", url: "/api/grants/missing" });
    expect(res.statusCode).toBe(404);
  });
});
