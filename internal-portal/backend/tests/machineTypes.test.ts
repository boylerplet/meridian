import Fastify from "fastify";
import { describe, expect, it } from "vitest";

import { registerMachineTypeRoutes } from "../src/routes/machineTypes.js";
import { FakePool, pgError } from "./fakePool.js";

function buildApp(pool: FakePool) {
  const app = Fastify();
  registerMachineTypeRoutes(app, pool as any);
  return app;
}

describe("POST /api/machine-types/:id/metrics", () => {
  it("defaults kind to analog and requires nominal/variance for it", async () => {
    const pool = new FakePool([]);
    const app = buildApp(pool);

    const res = await app.inject({
      method: "POST",
      url: "/api/machine-types/mt-1/metrics",
      payload: { metric_id: "temp", unit: "celsius", min: 0, max: 100 },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBeTruthy();
  });

  it("creates an analog metric with nominal/variance", async () => {
    const pool = new FakePool([
      [{ id: "m-1", machine_type_id: "mt-1", metric_id: "temp", kind: "analog", unit: "celsius", min: 0, max: 100, nominal: 50, variance: 2 }],
    ]);
    const app = buildApp(pool);

    const res = await app.inject({
      method: "POST",
      url: "/api/machine-types/mt-1/metrics",
      payload: { metric_id: "temp", unit: "celsius", min: 0, max: 100, kind: "analog", nominal: 50, variance: 2 },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().kind).toBe("analog");
  });

  it("rejects a state metric with no group", async () => {
    const pool = new FakePool([]);
    const app = buildApp(pool);

    const res = await app.inject({
      method: "POST",
      url: "/api/machine-types/mt-1/metrics",
      payload: { metric_id: "fan_on", unit: "bool", min: 0, max: 1, kind: "state" },
    });
    expect(res.statusCode).toBe(400);
  });

  it("rejects a cycle_trend metric when the machine type has no batch_cycle_ticks set", async () => {
    const pool = new FakePool([[{ batch_cycle_ticks: null }]]);
    const app = buildApp(pool);

    const res = await app.inject({
      method: "POST",
      url: "/api/machine-types/mt-1/metrics",
      payload: {
        metric_id: "moisture",
        unit: "percent",
        min: 0,
        max: 100,
        kind: "cycle_trend",
        trend_from: 80,
        trend_to: 60,
      },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toMatch(/batch_cycle_ticks/);
  });

  it("accepts a cycle_trend metric referencing another metric id as trend_from/trend_to", async () => {
    const pool = new FakePool([
      [{ batch_cycle_ticks: 180 }],
      [{ id: "m-2", machine_type_id: "mt-1", metric_id: "moisture", kind: "cycle_trend", trend_from: "initial", trend_to: "target" }],
    ]);
    const app = buildApp(pool);

    const res = await app.inject({
      method: "POST",
      url: "/api/machine-types/mt-1/metrics",
      payload: {
        metric_id: "moisture",
        unit: "percent",
        min: 0,
        max: 100,
        kind: "cycle_trend",
        trend_from: "initial",
        trend_to: "target",
      },
    });
    expect(res.statusCode).toBe(201);
  });

  it("rejects min >= max", async () => {
    const pool = new FakePool([]);
    const app = buildApp(pool);

    const res = await app.inject({
      method: "POST",
      url: "/api/machine-types/mt-1/metrics",
      payload: { metric_id: "temp", unit: "celsius", min: 100, max: 100, kind: "analog", nominal: 50, variance: 2 },
    });
    expect(res.statusCode).toBe(400);
  });

  it("surfaces a DB check-constraint violation as a 400", async () => {
    const pool = new FakePool([[{ batch_cycle_ticks: 180 }], []], [undefined as any, pgError("23514")]);
    const app = buildApp(pool);

    const res = await app.inject({
      method: "POST",
      url: "/api/machine-types/mt-1/metrics",
      payload: {
        metric_id: "moisture",
        unit: "percent",
        min: 0,
        max: 100,
        kind: "cycle_trend",
        trend_from: "initial",
        trend_to: "target",
      },
    });
    expect(res.statusCode).toBe(400);
  });
});

describe("PATCH /api/machine-types/:id", () => {
  it("updates batch_cycle_ticks", async () => {
    const pool = new FakePool([[{ id: "mt-1", key: "tea_withering", name: "Tea", batch_cycle_ticks: 180 }]]);
    const app = buildApp(pool);

    const res = await app.inject({
      method: "PATCH",
      url: "/api/machine-types/mt-1",
      payload: { batch_cycle_ticks: 180 },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().batch_cycle_ticks).toBe(180);
  });

  it("404s when the machine type doesn't exist", async () => {
    const pool = new FakePool([[]]);
    const app = buildApp(pool);

    const res = await app.inject({
      method: "PATCH",
      url: "/api/machine-types/missing",
      payload: { batch_cycle_ticks: 180 },
    });
    expect(res.statusCode).toBe(404);
  });
});
