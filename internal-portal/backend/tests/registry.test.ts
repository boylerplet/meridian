import Fastify from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { registerRegistryRoute } from "../src/routes/registry.js";
import { FakePool } from "./fakePool.js";

const API_KEY = "test-registry-key";

function buildApp(pool: FakePool) {
  const app = Fastify();
  registerRegistryRoute(app, pool as any);
  return app;
}

function get(app: ReturnType<typeof buildApp>) {
  return app.inject({ method: "GET", url: "/api/registry", headers: { "x-api-key": API_KEY } });
}

describe("GET /api/registry", () => {
  const originalKey = process.env.REGISTRY_API_KEY;

  beforeEach(() => {
    process.env.REGISTRY_API_KEY = API_KEY;
  });

  afterEach(() => {
    process.env.REGISTRY_API_KEY = originalKey;
  });

  it("rejects requests without a valid X-API-Key (machine-to-machine auth, not staff login)", async () => {
    const pool = new FakePool([[], [], []]);
    const app = buildApp(pool);

    const res = await app.inject({ method: "GET", url: "/api/registry" });
    expect(res.statusCode).toBe(401);
  });

  it("returns devices (with name) and grouped metric ranges (with full simulation shape)", async () => {
    const pool = new FakePool([
      [
        {
          node_id: "tea-withering-001",
          device_id: "dev-1",
          tenant_id: "ten-1",
          machine_type: "tea_withering",
          name: "Tea Withering Unit 1",
          interval_seconds: 60,
        },
      ],
      [{ key: "tea_withering", name: "Tea Withering System", batch_cycle_ticks: 180 }],
      [
        {
          machine_type: "tea_withering",
          metric_id: "current_moisture_pct",
          kind: "cycle_trend",
          unit: "percent",
          min: "0",
          max: "100",
          nominal: null,
          variance: null,
          group_name: null,
          edge: null,
          trend_from: "initial_moisture_pct",
          trend_to: "target_moisture_pct",
          noise: "0.3",
        },
        {
          machine_type: "tea_withering",
          metric_id: "loadcell_1",
          kind: "cycle_trend",
          unit: "grams",
          min: "0",
          max: "250",
          nominal: null,
          variance: null,
          group_name: null,
          edge: null,
          trend_from: "200.0",
          trend_to: "126.0",
          noise: "3",
        },
      ],
    ]);
    const app = buildApp(pool);

    const res = await get(app);
    expect(res.statusCode).toBe(200);
    const body = res.json();

    expect(body.devices).toEqual([
      {
        node_id: "tea-withering-001",
        device_id: "dev-1",
        tenant_id: "ten-1",
        machine_type: "tea_withering",
        name: "Tea Withering Unit 1",
        interval_seconds: 60,
      },
    ]);
    expect(body.machine_types.tea_withering).toEqual({ name: "Tea Withering System", batch_cycle_ticks: 180 });
    // trend_from referencing another metric id stays a string; a numeric literal comes back as a number
    expect(body.metric_ranges.tea_withering.current_moisture_pct).toMatchObject({
      unit: "percent",
      min: 0,
      max: 100,
      kind: "cycle_trend",
      trend_from: "initial_moisture_pct",
      trend_to: "target_moisture_pct",
      noise: 0.3,
    });
    expect(body.metric_ranges.tea_withering.loadcell_1).toMatchObject({
      unit: "grams",
      min: 0,
      max: 250,
      trend_from: 200.0,
      trend_to: 126.0,
      noise: 3,
    });
  });

  it("groups metric ranges by machine type separately", async () => {
    const pool = new FakePool([
      [],
      [],
      [
        {
          machine_type: "tea_withering",
          metric_id: "m1",
          kind: "analog",
          unit: "u",
          min: "0",
          max: "1",
          nominal: "0.5",
          variance: "0.1",
          group_name: null,
          edge: null,
          trend_from: null,
          trend_to: null,
          noise: "0",
        },
        {
          machine_type: "blast_furnace",
          metric_id: "m2",
          kind: "analog",
          unit: "u",
          min: "0",
          max: "1",
          nominal: "0.5",
          variance: "0.1",
          group_name: null,
          edge: null,
          trend_from: null,
          trend_to: null,
          noise: "0",
        },
      ],
    ]);
    const app = buildApp(pool);

    const res = await get(app);
    const body = res.json();
    expect(Object.keys(body.metric_ranges).sort()).toEqual(["blast_furnace", "tea_withering"]);
  });

  it("returns empty devices array and empty maps when nothing is enabled", async () => {
    const pool = new FakePool([[], [], []]);
    const app = buildApp(pool);

    const res = await get(app);
    expect(res.json()).toEqual({ devices: [], machine_types: {}, metric_ranges: {} });
  });

  it("queries only enabled, non-deactivated devices with non-deactivated site/tenant", async () => {
    const pool = new FakePool([[], [], []]);
    const app = buildApp(pool);

    await get(app);
    const deviceQuery = pool.calls[0].text;
    expect(deviceQuery).toMatch(/d\.enabled = true/);
    expect(deviceQuery).toMatch(/d\.deactivated_at IS NULL/);
    expect(deviceQuery).toMatch(/t\.deactivated_at IS NULL/);
    expect(deviceQuery).toMatch(/s\.deactivated_at IS NULL/);
  });
});
