import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";

const createSchema = z.object({
  name: z.string().min(1),
  region_id: z.string().uuid().nullish(), // nullable: a site doesn't require a region
});
const updateSchema = z.object({
  name: z.string().min(1).optional(),
  region_id: z.string().uuid().nullish(),
});

export function registerSiteRoutes(app: FastifyInstance, pool: Pool): void {
  app.get("/api/tenants/:tenantId/sites", async (request) => {
    const { tenantId } = request.params as { tenantId: string };
    const result = await pool.query(
      "SELECT * FROM sites WHERE tenant_id = $1 AND deactivated_at IS NULL ORDER BY name",
      [tenantId]
    );
    return result.rows;
  });

  app.post("/api/tenants/:tenantId/sites", async (request, reply) => {
    const { tenantId } = request.params as { tenantId: string };
    const parsed = createSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    try {
      const result = await pool.query(
        "INSERT INTO sites (tenant_id, region_id, name) VALUES ($1, $2, $3) RETURNING *",
        [tenantId, parsed.data.region_id ?? null, parsed.data.name]
      );
      return reply.code(201).send(result.rows[0]);
    } catch (e: any) {
      if (e.code === "23505") return reply.code(409).send({ error: "site name already in use for this tenant" });
      if (e.code === "23503") return reply.code(404).send({ error: "tenant or region not found (or region belongs to a different tenant)" });
      throw e;
    }
  });

  app.get("/api/sites/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const result = await pool.query("SELECT * FROM sites WHERE id = $1", [id]);
    if (result.rowCount === 0) return reply.code(404).send({ error: "site not found" });
    return result.rows[0];
  });

  app.patch("/api/sites/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = updateSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    const fields = parsed.data;
    if (Object.keys(fields).length === 0) return reply.code(400).send({ error: "no fields to update" });

    const setClauses = Object.keys(fields).map((key, i) => `${key} = $${i + 2}`);
    const values = Object.values(fields).map((v) => v ?? null);
    try {
      const result = await pool.query(
        `UPDATE sites SET ${setClauses.join(", ")} WHERE id = $1 RETURNING *`,
        [id, ...values]
      );
      if (result.rowCount === 0) return reply.code(404).send({ error: "site not found" });
      return result.rows[0];
    } catch (e: any) {
      if (e.code === "23503") return reply.code(404).send({ error: "region not found (or belongs to a different tenant)" });
      throw e;
    }
  });

  app.delete("/api/sites/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const result = await pool.query(
      "UPDATE sites SET deactivated_at = now() WHERE id = $1 AND deactivated_at IS NULL RETURNING *",
      [id]
    );
    if (result.rowCount === 0) return reply.code(404).send({ error: "site not found or already inactive" });
    return result.rows[0];
  });
}
