import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";

import { requireRegistryApiKey } from "./registryAuth.js";

/**
 * The endpoint both data-ingestion-pipeline AND mock-data-generator poll.
 * data-ingestion-pipeline only reads devices[]/metric_ranges[machine_type][metric_id].min/max
 * (see core/device_registry_client.py) and ignores the rest. mock-data-generator
 * reads the full per-metric shape (kind/nominal/variance/group/edge/trend_from/
 * trend_to/noise) plus machine_types[key].batch_cycle_ticks to reconstruct its
 * simulation config — there is no local YAML anywhere anymore; this table
 * (postgres/schema.sql) is the only source of truth for both consumers.
 *
 * Disabled/deactivated devices, sites, and tenants are excluded entirely —
 * not flagged, just absent — so each Python consumer's existing "unknown
 * node_id -> skip + warn" behavior handles the on/off switch for free.
 */
export function registerRegistryRoute(app: FastifyInstance, pool: Pool): void {
  app.get("/api/registry", { preHandler: requireRegistryApiKey }, async () => {
    const devicesResult = await pool.query(`
      SELECT d.node_id, d.id AS device_id, d.tenant_id, mt.key AS machine_type, d.name, d.interval_seconds
      FROM devices d
      JOIN machine_types mt ON mt.id = d.machine_type_id
      JOIN tenants t ON t.id = d.tenant_id AND t.deactivated_at IS NULL
      JOIN sites s ON s.id = d.site_id AND s.deactivated_at IS NULL
      WHERE d.enabled = true AND d.deactivated_at IS NULL
      ORDER BY d.node_id
    `);

    const machineTypesResult = await pool.query(`
      SELECT key, name, batch_cycle_ticks FROM machine_types ORDER BY key
    `);

    const metricsResult = await pool.query(`
      SELECT mt.key AS machine_type, mtm.metric_id, mtm.kind, mtm.unit, mtm.min, mtm.max,
             mtm.nominal, mtm.variance, mtm.group_name, mtm.edge, mtm.trend_from, mtm.trend_to, mtm.noise
      FROM machine_type_metrics mtm
      JOIN machine_types mt ON mt.id = mtm.machine_type_id
      ORDER BY mt.key, mtm.metric_id
    `);

    const machineTypes: Record<string, { name: string; batch_cycle_ticks: number | null }> = {};
    for (const row of machineTypesResult.rows) {
      machineTypes[row.key] = { name: row.name, batch_cycle_ticks: row.batch_cycle_ticks };
    }

    const metricRanges: Record<string, Record<string, Record<string, unknown>>> = {};
    for (const row of metricsResult.rows) {
      metricRanges[row.machine_type] ??= {};
      metricRanges[row.machine_type][row.metric_id] = {
        unit: row.unit,
        min: Number(row.min),
        max: Number(row.max),
        kind: row.kind,
        nominal: row.nominal == null ? null : Number(row.nominal),
        variance: row.variance == null ? null : Number(row.variance),
        group: row.group_name,
        edge: row.edge,
        trend_from: parseTrendEndpoint(row.trend_from),
        trend_to: parseTrendEndpoint(row.trend_to),
        noise: Number(row.noise),
      };
    }

    return {
      devices: devicesResult.rows.map((row) => ({
        node_id: row.node_id,
        device_id: row.device_id,
        tenant_id: row.tenant_id,
        machine_type: row.machine_type,
        name: row.name,
        interval_seconds: row.interval_seconds,
      })),
      machine_types: machineTypes,
      metric_ranges: metricRanges,
    };
  });
}

// trend_from/trend_to are stored as TEXT because each endpoint is either a
// literal number ("200.0") or another metric's id ("initial_moisture_pct") —
// numeric strings come back as JSON numbers, everything else passes through
// as a string reference (see MetricConfig.trend_from in mock-data-generator).
function parseTrendEndpoint(raw: string | null): number | string | null {
  if (raw == null || raw.trim() === "") return raw;
  const n = Number(raw);
  return Number.isNaN(n) ? raw : n;
}
