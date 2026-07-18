import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";

const createSchema = z.object({ name: z.string().min(1) });
const updateSchema = z.object({ name: z.string().min(1).optional() });

export function registerRegionRoutes(app: FastifyInstance, pool: Pool): void {
  // Nested under tenant: a client onboards Site-only by default, and adds
  // Region rows only when they expand — see memory-bank/frontend-requirements.md.
  app.get("/api/tenants/:tenantId/regions", async (request) => {
    const { tenantId } = request.params as { tenantId: string };
    const result = await pool.query(
      "SELECT * FROM regions WHERE tenant_id = $1 AND deactivated_at IS NULL ORDER BY name",
      [tenantId]
    );
    return result.rows;
  });

  app.post("/api/tenants/:tenantId/regions", async (request, reply) => {
    const { tenantId } = request.params as { tenantId: string };
    const parsed = createSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    try {
      const result = await pool.query(
        "INSERT INTO regions (tenant_id, name) VALUES ($1, $2) RETURNING *",
        [tenantId, parsed.data.name]
      );
      return reply.code(201).send(result.rows[0]);
    } catch (e: any) {
      if (e.code === "23505") return reply.code(409).send({ error: "region name already in use for this tenant" });
      if (e.code === "23503") return reply.code(404).send({ error: "tenant not found" });
      throw e;
    }
  });

  app.get("/api/regions/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const result = await pool.query("SELECT * FROM regions WHERE id = $1", [id]);
    if (result.rowCount === 0) return reply.code(404).send({ error: "region not found" });
    return result.rows[0];
  });

  app.patch("/api/regions/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = updateSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    if (Object.keys(parsed.data).length === 0) return reply.code(400).send({ error: "no fields to update" });
    const result = await pool.query(
      "UPDATE regions SET name = $2 WHERE id = $1 RETURNING *",
      [id, parsed.data.name]
    );
    if (result.rowCount === 0) return reply.code(404).send({ error: "region not found" });
    return result.rows[0];
  });

  app.delete("/api/regions/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const result = await pool.query(
      "UPDATE regions SET deactivated_at = now() WHERE id = $1 AND deactivated_at IS NULL RETURNING *",
      [id]
    );
    if (result.rowCount === 0) return reply.code(404).send({ error: "region not found or already inactive" });
    return result.rows[0];
  });
}
