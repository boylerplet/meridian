import Fastify from "fastify";
import cookie from "@fastify/cookie";
import jwt from "@fastify/jwt";
import bcrypt from "bcryptjs";
import { beforeEach, describe, expect, it } from "vitest";

import { registerAuthRoutes } from "../src/routes/auth.js";
import { FakePool } from "./fakePool.js";

async function buildApp(pool: FakePool) {
  const app = Fastify();
  await app.register(cookie);
  await app.register(jwt, { secret: "test-secret", cookie: { cookieName: "portal_session", signed: false } });
  registerAuthRoutes(app, pool as any);
  await app.ready();
  return app;
}

function extractCookieHeader(res: { cookies: { name: string; value: string }[] }): string {
  const c = res.cookies.find((c) => c.name === "portal_session");
  return c ? `portal_session=${c.value}` : "";
}

describe("auth routes", () => {
  let passwordHash: string;

  beforeEach(async () => {
    passwordHash = await bcrypt.hash("correct-password", 4);
  });

  it("POST /api/auth/login succeeds with correct credentials and sets a cookie", async () => {
    const pool = new FakePool([[{ id: "u-1", username: "admin", password_hash: passwordHash }]]);
    const app = await buildApp(pool);

    const res = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { username: "admin", password: "correct-password" },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ id: "u-1", username: "admin" });
    expect(extractCookieHeader(res)).toMatch(/^portal_session=/);
  });

  it("POST /api/auth/login rejects a wrong password", async () => {
    const pool = new FakePool([[{ id: "u-1", username: "admin", password_hash: passwordHash }]]);
    const app = await buildApp(pool);

    const res = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { username: "admin", password: "wrong" },
    });
    expect(res.statusCode).toBe(401);
  });

  it("POST /api/auth/login rejects an unknown username", async () => {
    const pool = new FakePool([[]]);
    const app = await buildApp(pool);

    const res = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { username: "nobody", password: "whatever" },
    });
    expect(res.statusCode).toBe(401);
  });

  it("GET /api/auth/me returns 401 with no cookie", async () => {
    const pool = new FakePool([]);
    const app = await buildApp(pool);

    const res = await app.inject({ method: "GET", url: "/api/auth/me" });
    expect(res.statusCode).toBe(401);
  });

  it("GET /api/auth/me returns the user once logged in", async () => {
    const pool = new FakePool([[{ id: "u-1", username: "admin", password_hash: passwordHash }]]);
    const app = await buildApp(pool);

    const loginRes = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { username: "admin", password: "correct-password" },
    });
    const cookieHeader = extractCookieHeader(loginRes);

    const meRes = await app.inject({ method: "GET", url: "/api/auth/me", headers: { cookie: cookieHeader } });
    expect(meRes.statusCode).toBe(200);
    expect(meRes.json()).toEqual({ id: "u-1", username: "admin" });
  });

  it("POST /api/auth/logout clears the cookie", async () => {
    const pool = new FakePool([]);
    const app = await buildApp(pool);

    const res = await app.inject({ method: "POST", url: "/api/auth/logout" });
    expect(res.statusCode).toBe(200);
    const setCookie = res.headers["set-cookie"];
    expect(String(setCookie)).toMatch(/portal_session=;/);
  });
});
