/**
 * Seeds the tenant/site/machine-types/devices that mock-data-generator
 * actually emits telemetry for, via the real portal API (not direct DB
 * access) — this is what an operator would do by hand through the UI, just
 * scripted for local dev.
 *
 * mock-data-generator has no local config anymore — it polls GET /api/registry
 * (same as data-ingestion-pipeline), so this script IS what makes it simulate
 * anything at all. Without this, both /api/registry and the simulator have
 * zero devices, and any old cached YAML reference (archived at
 * memory-bank/archive/mock-data-generator-legacy-config/) is just documentation.
 *
 * Idempotent — safe to re-run against an already-seeded DB.
 *
 * Usage: PORTAL_ADMIN_USERNAME=... PORTAL_ADMIN_PASSWORD=... npx tsx scripts/seed-demo.ts
 */

const API_BASE = process.env.SEED_API_BASE_URL ?? "http://localhost:4000";
const ADMIN_USERNAME = process.env.PORTAL_ADMIN_USERNAME;
const ADMIN_PASSWORD = process.env.PORTAL_ADMIN_PASSWORD;

if (!ADMIN_USERNAME || !ADMIN_PASSWORD) {
  throw new Error("PORTAL_ADMIN_USERNAME/PORTAL_ADMIN_PASSWORD env vars are required to log in");
}

const TENANT = { name: "Assam Tea Estates Pvt Ltd", slug: "assam-tea-estates" };
const SITE_NAME = "Guwahati Factory";

type MetricDef = {
  metric_id: string;
  unit: string;
  min: number;
  max: number;
  kind?: "analog" | "state" | "cycle_edge" | "cycle_trend";
  nominal?: number;
  variance?: number;
  group?: string;
  edge?: "start" | "end";
  trend_from?: number | string;
  trend_to?: number | string;
  noise?: number;
};

// This IS mock-data-generator's simulation config now — matches what used to
// live in mock-data-generator/config/machine_types/*.yaml (archived at
// memory-bank/archive/mock-data-generator-legacy-config/ for reference only).
const MACHINE_TYPES: Record<string, { name: string; batch_cycle_ticks?: number; metrics: MetricDef[] }> = {
  tea_withering: {
    name: "Tea Withering System",
    batch_cycle_ticks: 180,
    metrics: [
      { metric_id: "initial_moisture_pct", unit: "percent", min: 70.0, max: 85.0, nominal: 78.0, variance: 0.5 },
      { metric_id: "target_moisture_pct", unit: "percent", min: 55.0, max: 70.0, nominal: 65.0, variance: 0.3 },
      {
        metric_id: "current_moisture_pct",
        unit: "percent",
        min: 0.0,
        max: 100.0,
        kind: "cycle_trend",
        trend_from: "initial_moisture_pct",
        trend_to: "target_moisture_pct",
        noise: 0.3,
      },
      { metric_id: "loadcell_1", unit: "grams", min: 0.0, max: 250.0, kind: "cycle_trend", trend_from: 200.0, trend_to: 126.0, noise: 3.0 },
      { metric_id: "loadcell_2", unit: "grams", min: 0.0, max: 250.0, kind: "cycle_trend", trend_from: 195.0, trend_to: 123.0, noise: 3.0 },
      { metric_id: "loadcell_3", unit: "grams", min: 0.0, max: 250.0, kind: "cycle_trend", trend_from: 205.0, trend_to: 129.0, noise: 3.0 },
      { metric_id: "ambient_dry_bulb_temp_f", unit: "fahrenheit", min: 55.0, max: 95.0, nominal: 73.0, variance: 1.0 },
      { metric_id: "ambient_wet_bulb_temp_f", unit: "fahrenheit", min: 50.0, max: 85.0, nominal: 66.0, variance: 0.8 },
      { metric_id: "trough_dry_bulb_temp_f", unit: "fahrenheit", min: 60.0, max: 100.0, nominal: 75.0, variance: 1.0 },
      { metric_id: "trough_wet_bulb_temp_f", unit: "fahrenheit", min: 55.0, max: 90.0, nominal: 68.0, variance: 0.8 },
      { metric_id: "inlet_air_temp_f", unit: "fahrenheit", min: 65.0, max: 130.0, nominal: 90.0, variance: 1.5 },
      { metric_id: "fan_on_state", unit: "bool", min: 0.0, max: 1.0, kind: "state", group: "fan_state" },
      { metric_id: "fan_off_state", unit: "bool", min: 0.0, max: 1.0, kind: "state", group: "fan_state" },
      { metric_id: "fan_reverse_state", unit: "bool", min: 0.0, max: 1.0, kind: "state", group: "fan_state" },
      { metric_id: "flame_on_state", unit: "bool", min: 0.0, max: 1.0, kind: "state", group: "flame_state" },
      { metric_id: "flame_off_state", unit: "bool", min: 0.0, max: 1.0, kind: "state", group: "flame_state" },
      { metric_id: "recipe_start", unit: "bool", min: 0.0, max: 1.0, kind: "cycle_edge", edge: "start" },
      { metric_id: "recipe_end", unit: "bool", min: 0.0, max: 1.0, kind: "cycle_edge", edge: "end" },
    ],
  },
  blast_furnace: {
    name: "Blast Furnace",
    metrics: [
      { metric_id: "zone1_temp", unit: "celsius", min: 800.0, max: 1600.0, nominal: 1250.0, variance: 15.0 },
      { metric_id: "zone2_temp", unit: "celsius", min: 800.0, max: 1600.0, nominal: 1300.0, variance: 15.0 },
      { metric_id: "zone3_temp", unit: "celsius", min: 800.0, max: 1600.0, nominal: 1200.0, variance: 15.0 },
      { metric_id: "fuel_flow", unit: "cubic_meters_per_hour", min: 0.0, max: 500.0, nominal: 280.0, variance: 5.0 },
      { metric_id: "air_pressure", unit: "kpa", min: 0.0, max: 300.0, nominal: 180.0, variance: 3.0 },
      { metric_id: "exhaust_temp", unit: "celsius", min: 100.0, max: 800.0, nominal: 420.0, variance: 10.0 },
      { metric_id: "slag_rate", unit: "kg_per_hour", min: 0.0, max: 1000.0, nominal: 450.0, variance: 8.0 },
      { metric_id: "iron_output_temp", unit: "celsius", min: 1000.0, max: 1600.0, nominal: 1480.0, variance: 10.0 },
      { metric_id: "oxygen_enrichment", unit: "percent", min: 0.0, max: 40.0, nominal: 22.0, variance: 0.5 },
      { metric_id: "burden_weight", unit: "kg", min: 0.0, max: 5000.0, nominal: 3200.0, variance: 20.0 },
    ],
  },
};

const DEVICES = [
  { node_id: "tea-withering-001", name: "Tea Withering Unit 1", machine_type: "tea_withering", interval_seconds: 60 },
  { node_id: "tea-withering-002", name: "Tea Withering Unit 2", machine_type: "tea_withering", interval_seconds: 60 },
  { node_id: "blast-furnace-001", name: "Blast Furnace Unit 1", machine_type: "blast_furnace", interval_seconds: 30 },
  { node_id: "blast-furnace-002", name: "Blast Furnace Unit 2", machine_type: "blast_furnace", interval_seconds: 30 },
];

let sessionCookie = "";

async function api(path: string, init?: RequestInit): Promise<Response> {
  return fetch(`${API_BASE}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(sessionCookie ? { Cookie: sessionCookie } : {}), ...init?.headers },
  });
}

async function login(): Promise<void> {
  const res = await fetch(`${API_BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: ADMIN_USERNAME, password: ADMIN_PASSWORD }),
  });
  if (!res.ok) throw new Error(`login failed: ${res.status} ${await res.text()}`);
  const setCookie = res.headers.get("set-cookie");
  if (!setCookie) throw new Error("login succeeded but no session cookie was returned");
  sessionCookie = setCookie.split(";")[0];
  console.log(`Logged in as ${ADMIN_USERNAME}`);
}

async function ensureTenant(): Promise<{ id: string }> {
  const existing = await (await api("/api/tenants")).json();
  const found = existing.find((t: any) => t.slug === TENANT.slug);
  if (found) {
    console.log(`Tenant '${TENANT.name}' already exists`);
    return found;
  }
  const res = await api("/api/tenants", { method: "POST", body: JSON.stringify(TENANT) });
  if (!res.ok) throw new Error(`create tenant failed: ${res.status} ${await res.text()}`);
  console.log(`Created tenant '${TENANT.name}'`);
  return res.json();
}

async function ensureSite(tenantId: string): Promise<{ id: string }> {
  const existing = await (await api(`/api/tenants/${tenantId}/sites`)).json();
  const found = existing.find((s: any) => s.name === SITE_NAME);
  if (found) {
    console.log(`Site '${SITE_NAME}' already exists`);
    return found;
  }
  const res = await api(`/api/tenants/${tenantId}/sites`, { method: "POST", body: JSON.stringify({ name: SITE_NAME }) });
  if (!res.ok) throw new Error(`create site failed: ${res.status} ${await res.text()}`);
  console.log(`Created site '${SITE_NAME}'`);
  return res.json();
}

async function ensureMachineType(key: string): Promise<{ id: string }> {
  const def = MACHINE_TYPES[key];
  const existing = await (await api("/api/machine-types")).json();
  let machineType = existing.find((mt: any) => mt.key === key);

  if (!machineType) {
    const res = await api("/api/machine-types", {
      method: "POST",
      body: JSON.stringify({ key, name: def.name, batch_cycle_ticks: def.batch_cycle_ticks }),
    });
    if (!res.ok) throw new Error(`create machine type failed: ${res.status} ${await res.text()}`);
    machineType = await res.json();
    console.log(`Created machine type '${key}'`);
  } else if (machineType.batch_cycle_ticks !== (def.batch_cycle_ticks ?? null)) {
    const res = await api(`/api/machine-types/${machineType.id}`, {
      method: "PATCH",
      body: JSON.stringify({ batch_cycle_ticks: def.batch_cycle_ticks ?? null }),
    });
    if (!res.ok) throw new Error(`update machine type '${key}' failed: ${res.status} ${await res.text()}`);
    machineType = await res.json();
    console.log(`Machine type '${key}' already exists — synced batch_cycle_ticks`);
  } else {
    console.log(`Machine type '${key}' already exists`);
  }

  const existingMetrics = await (await api(`/api/machine-types/${machineType.id}/metrics`)).json();
  const existingMetricIds = new Set(existingMetrics.map((m: any) => m.metric_id));
  for (const metric of def.metrics) {
    if (existingMetricIds.has(metric.metric_id)) continue;
    const res = await api(`/api/machine-types/${machineType.id}/metrics`, { method: "POST", body: JSON.stringify(metric) });
    if (!res.ok) throw new Error(`create metric '${metric.metric_id}' failed: ${res.status} ${await res.text()}`);
  }
  console.log(`  ${def.metrics.length} metrics ensured for '${key}'`);

  return machineType;
}

async function ensureDevice(
  tenantId: string,
  siteId: string,
  machineTypeIds: Record<string, string>,
  device: (typeof DEVICES)[number]
): Promise<void> {
  const existing = await (await api(`/api/tenants/${tenantId}/devices`)).json();
  if (existing.some((d: any) => d.node_id === device.node_id)) {
    console.log(`Device '${device.node_id}' already exists`);
    return;
  }
  const res = await api(`/api/tenants/${tenantId}/devices`, {
    method: "POST",
    body: JSON.stringify({
      site_id: siteId,
      node_id: device.node_id,
      machine_type_id: machineTypeIds[device.machine_type],
      name: device.name,
      interval_seconds: device.interval_seconds,
    }),
  });
  if (!res.ok) throw new Error(`create device '${device.node_id}' failed: ${res.status} ${await res.text()}`);
  console.log(`Created device '${device.node_id}'`);
}

async function main() {
  await login();
  const tenant = await ensureTenant();
  const site = await ensureSite(tenant.id);

  const machineTypeIds: Record<string, string> = {};
  for (const key of Object.keys(MACHINE_TYPES)) {
    const mt = await ensureMachineType(key);
    machineTypeIds[key] = mt.id;
  }

  for (const device of DEVICES) {
    await ensureDevice(tenant.id, site.id, machineTypeIds, device);
  }

  console.log("Seed complete.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
