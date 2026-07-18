import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";

const createSchema = z.object({
  site_id: z.string().uuid(),
  node_id: z.string().min(1), // Anedya/mock node id — wire "node" field, globally unique
  machine_type_id: z.string().uuid(),
  name: z.string().min(1),
  interval_seconds: z.number().int().positive().default(60),
  enabled: z.boolean().default(true),
});

const updateSchema = z.object({
  name: z.string().min(1).optional(),
  interval_seconds: z.number().int().positive().optional(),
  enabled: z.boolean().optional(), // the central on/off switch for data collection
});

export function registerDeviceRoutes(app: FastifyInstance, pool: Pool): void {
  app.get("/api/tenants/:tenantId/devices", async (request) => {
    const { tenantId } = request.params as { tenantId: string };
    const result = await pool.query(
      "SELECT * FROM devices WHERE tenant_id = $1 AND deactivated_at IS NULL ORDER BY name",
      [tenantId]
    );
    return result.rows;
  });

  app.post("/api/tenants/:tenantId/devices", async (request, reply) => {
    const { tenantId } = request.params as { tenantId: string };
    const parsed = createSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    const { site_id, node_id, machine_type_id, name, interval_seconds, enabled } = parsed.data;
    try {
      const result = await pool.query(
        `INSERT INTO devices (tenant_id, site_id, node_id, machine_type_id, name, interval_seconds, enabled)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
        [tenantId, site_id, node_id, machine_type_id, name, interval_seconds, enabled]
      );
      return reply.code(201).send(result.rows[0]);
    } catch (e: any) {
      if (e.code === "23505") return reply.code(409).send({ error: "node_id already registered" });
      if (e.code === "23503") return reply.code(404).send({ error: "site or machine type not found (or site belongs to a different tenant)" });
      throw e;
    }
  });

  app.get("/api/devices/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const result = await pool.query("SELECT * FROM devices WHERE id = $1", [id]);
    if (result.rowCount === 0) return reply.code(404).send({ error: "device not found" });
    return result.rows[0];
  });

  app.patch("/api/devices/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = updateSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    const fields = parsed.data;
    if (Object.keys(fields).length === 0) return reply.code(400).send({ error: "no fields to update" });

    const setClauses = Object.keys(fields).map((key, i) => `${key} = $${i + 2}`);
    const values = Object.values(fields);
    const result = await pool.query(
      `UPDATE devices SET ${setClauses.join(", ")} WHERE id = $1 RETURNING *`,
      [id, ...values]
    );
    if (result.rowCount === 0) return reply.code(404).send({ error: "device not found" });
    return result.rows[0];
  });

  app.delete("/api/devices/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const result = await pool.query(
      "UPDATE devices SET deactivated_at = now() WHERE id = $1 AND deactivated_at IS NULL RETURNING *",
      [id]
    );
    if (result.rowCount === 0) return reply.code(404).send({ error: "device not found or already inactive" });
    return result.rows[0];
  });
}
