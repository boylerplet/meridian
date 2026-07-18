import { describe, expect, it, vi } from "vitest";

import { bootstrapAdminIfNeeded } from "../src/bootstrapAdmin.js";
import { FakePool } from "./fakePool.js";

function logger() {
  return { warn: vi.fn(), info: vi.fn() };
}

describe("bootstrapAdminIfNeeded", () => {
  it("does nothing when portal_users already has rows", async () => {
    const pool = new FakePool([[{ count: 1 }]]);
    const log = logger();

    await bootstrapAdminIfNeeded(pool as any, log);
    expect(pool.calls.length).toBe(1); // only the count query, no INSERT
    expect(log.info).not.toHaveBeenCalled();
  });

  it("warns and does nothing when table is empty but env vars are missing", async () => {
    delete process.env.PORTAL_ADMIN_USERNAME;
    delete process.env.PORTAL_ADMIN_PASSWORD;
    const pool = new FakePool([[{ count: 0 }]]);
    const log = logger();

    await bootstrapAdminIfNeeded(pool as any, log);
    expect(log.warn).toHaveBeenCalled();
    expect(pool.calls.length).toBe(1);
  });

  it("creates the admin user from env vars when table is empty", async () => {
    process.env.PORTAL_ADMIN_USERNAME = "admin";
    process.env.PORTAL_ADMIN_PASSWORD = "super-secret";
    const pool = new FakePool([[{ count: 0 }], []]);
    const log = logger();

    await bootstrapAdminIfNeeded(pool as any, log);
    expect(pool.calls.length).toBe(2);
    expect(pool.calls[1].text).toMatch(/INSERT INTO portal_users/);
    expect(pool.calls[1].values?.[0]).toBe("admin");
    expect(log.info).toHaveBeenCalled();

    delete process.env.PORTAL_ADMIN_USERNAME;
    delete process.env.PORTAL_ADMIN_PASSWORD;
  });
});
