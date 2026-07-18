import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";

const createTypeSchema = z.object({
  key: z.string().min(1).regex(/^[a-z0-9_]+$/, "key must be lowercase snake_case (matches the machine_type key on the wire)"),
  name: z.string().min(1),
  batch_cycle_ticks: z.number().int().min(2).optional(),
});

const updateTypeSchema = z.object({
  name: z.string().min(1).optional(),
  batch_cycle_ticks: z.number().int().min(2).nullable().optional(),
});

// Per-kind required fields mirror mock-data-generator's old config_loader.py
// validation (_parse_metric) — now enforced here (and backstopped by the
// machine_type_metrics_kind_fields_check DB constraint) instead of against
// YAML. trend_from/trend_to accept either a number (literal) or a string
// (another metric's id) — see postgres/schema.sql's column comments.
const metricBase = { metric_id: z.string().min(1), unit: z.string().min(1), min: z.number(), max: z.number() };
const trendEndpoint = z.union([z.number(), z.string().min(1)]);

const createMetricSchema = z.preprocess(
  (val) => (val && typeof val === "object" && !("kind" in val) ? { ...val, kind: "analog" } : val),
  z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("analog"), ...metricBase, nominal: z.number(), variance: z.number() }),
    z.object({ kind: z.literal("state"), ...metricBase, group: z.string().min(1) }),
    z.object({ kind: z.literal("cycle_edge"), ...metricBase, edge: z.enum(["start", "end"]) }),
    z.object({
      kind: z.literal("cycle_trend"),
      ...metricBase,
      trend_from: trendEndpoint,
      trend_to: trendEndpoint,
      noise: z.number().optional(),
    }),
  ])
);

// Partial updates aren't validated per-kind here — the DB CHECK constraint
// is the final word on whether the resulting row is internally consistent.
const updateMetricSchema = z.object({
  unit: z.string().min(1).optional(),
  min: z.number().optional(),
  max: z.number().optional(),
  kind: z.enum(["analog", "state", "cycle_edge", "cycle_trend"]).optional(),
  nominal: z.number().nullable().optional(),
  variance: z.number().nullable().optional(),
  group: z.string().min(1).nullable().optional(),
  edge: z.enum(["start", "end"]).nullable().optional(),
  trend_from: trendEndpoint.nullable().optional(),
  trend_to: trendEndpoint.nullable().optional(),
  noise: z.number().optional(),
});

const CYCLE_KINDS = new Set(["cycle_edge", "cycle_trend"]);

function isCheckViolation(e: any): boolean {
  return e?.code === "23514";
}

// Global reference data, not tenant-scoped — see postgres/schema.sql. Full
// simulation shape (kind/nominal/variance/group/edge/trend/noise) lives here
// now too, served alongside unit/min/max over GET /api/registry — see
// routes/registry.ts. mock-data-generator has no local config of its own.
export function registerMachineTypeRoutes(app: FastifyInstance, pool: Pool): void {
  app.get("/api/machine-types", async () => {
    const result = await pool.query("SELECT * FROM machine_types ORDER BY name");
    return result.rows;
  });

  app.post("/api/machine-types", async (request, reply) => {
    const parsed = createTypeSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    try {
      const result = await pool.query(
        "INSERT INTO machine_types (key, name, batch_cycle_ticks) VALUES ($1, $2, $3) RETURNING *",
        [parsed.data.key, parsed.data.name, parsed.data.batch_cycle_ticks ?? null]
      );
      return reply.code(201).send(result.rows[0]);
    } catch (e: any) {
      if (e.code === "23505") return reply.code(409).send({ error: "machine type key already exists" });
      throw e;
    }
  });

  app.patch("/api/machine-types/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = updateTypeSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    const fields = parsed.data;
    if (Object.keys(fields).length === 0) return reply.code(400).send({ error: "no fields to update" });

    const setClauses = Object.keys(fields).map((key, i) => `${key} = $${i + 2}`);
    const values = Object.values(fields);
    const result = await pool.query(
      `UPDATE machine_types SET ${setClauses.join(", ")} WHERE id = $1 RETURNING *`,
      [id, ...values]
    );
    if (result.rowCount === 0) return reply.code(404).send({ error: "machine type not found" });
    return result.rows[0];
  });

  app.get("/api/machine-types/:id/metrics", async (request, reply) => {
    const { id } = request.params as { id: string };
    const result = await pool.query(
      "SELECT * FROM machine_type_metrics WHERE machine_type_id = $1 ORDER BY metric_id",
      [id]
    );
    return result.rows;
  });

  app.post("/api/machine-types/:id/metrics", async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = createMetricSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    const data = parsed.data;
    if (data.min >= data.max) return reply.code(400).send({ error: "min must be < max" });

    if (CYCLE_KINDS.has(data.kind)) {
      const typeRow = await pool.query("SELECT batch_cycle_ticks FROM machine_types WHERE id = $1", [id]);
      if (typeRow.rowCount === 0) return reply.code(404).send({ error: "machine type not found" });
      if (typeRow.rows[0].batch_cycle_ticks == null) {
        return reply.code(400).send({
          error: `machine type must have batch_cycle_ticks set before adding a '${data.kind}' metric`,
        });
      }
    }

    const nominal = data.kind === "analog" ? data.nominal : null;
    const variance = data.kind === "analog" ? data.variance : null;
    const group = data.kind === "state" ? data.group : null;
    const edge = data.kind === "cycle_edge" ? data.edge : null;
    const trendFrom = data.kind === "cycle_trend" ? String(data.trend_from) : null;
    const trendTo = data.kind === "cycle_trend" ? String(data.trend_to) : null;
    const noise = data.kind === "cycle_trend" ? (data.noise ?? 0) : 0;

    try {
      const result = await pool.query(
        `INSERT INTO machine_type_metrics
           (machine_type_id, metric_id, kind, unit, min, max, nominal, variance, group_name, edge, trend_from, trend_to, noise)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         RETURNING *`,
        [id, data.metric_id, data.kind, data.unit, data.min, data.max, nominal, variance, group, edge, trendFrom, trendTo, noise]
      );
      return reply.code(201).send(result.rows[0]);
    } catch (e: any) {
      if (e.code === "23505") return reply.code(409).send({ error: "metric_id already defined for this machine type" });
      if (e.code === "23503") return reply.code(404).send({ error: "machine type not found" });
      if (isCheckViolation(e)) return reply.code(400).send({ error: "metric fields are inconsistent with its kind" });
      throw e;
    }
  });

  app.patch("/api/machine-type-metrics/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = updateMetricSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    const { group, trend_from, trend_to, ...rest } = parsed.data;
    const fields: Record<string, unknown> = { ...rest };
    if ("group" in parsed.data) fields.group_name = group;
    if ("trend_from" in parsed.data) fields.trend_from = trend_from == null ? null : String(trend_from);
    if ("trend_to" in parsed.data) fields.trend_to = trend_to == null ? null : String(trend_to);
    if (Object.keys(fields).length === 0) return reply.code(400).send({ error: "no fields to update" });

    const setClauses = Object.keys(fields).map((key, i) => `${key} = $${i + 2}`);
    const values = Object.values(fields);
    try {
      const result = await pool.query(
        `UPDATE machine_type_metrics SET ${setClauses.join(", ")} WHERE id = $1 RETURNING *`,
        [id, ...values]
      );
      if (result.rowCount === 0) return reply.code(404).send({ error: "metric not found" });
      return result.rows[0];
    } catch (e: any) {
      if (isCheckViolation(e)) return reply.code(400).send({ error: "metric fields are inconsistent with its kind" });
      throw e;
    }
  });

  app.delete("/api/machine-type-metrics/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const result = await pool.query("DELETE FROM machine_type_metrics WHERE id = $1 RETURNING *", [id]);
    if (result.rowCount === 0) return reply.code(404).send({ error: "metric not found" });
    return result.rows[0];
  });
}
