import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";

const createSchema = z.object({
  name: z.string().min(1),
  slug: z.string().min(1).regex(/^[a-z0-9-]+$/, "slug must be lowercase, digits, and hyphens only"),
});

const updateSchema = z.object({
  name: z.string().min(1).optional(),
  slug: z.string().min(1).regex(/^[a-z0-9-]+$/).optional(),
});

export function registerTenantRoutes(app: FastifyInstance, pool: Pool): void {
  app.get("/api/tenants", async (request) => {
    const includeInactive = (request.query as { include_inactive?: string }).include_inactive === "true";
    const where = includeInactive ? "" : "WHERE deactivated_at IS NULL";
    const result = await pool.query(`SELECT * FROM tenants ${where} ORDER BY name`);
    return result.rows;
  });

  app.get("/api/tenants/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const result = await pool.query("SELECT * FROM tenants WHERE id = $1", [id]);
    if (result.rowCount === 0) return reply.code(404).send({ error: "tenant not found" });
    return result.rows[0];
  });

  app.post("/api/tenants", async (request, reply) => {
    const parsed = createSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    const { name, slug } = parsed.data;
    try {
      const result = await pool.query(
        "INSERT INTO tenants (name, slug) VALUES ($1, $2) RETURNING *",
        [name, slug]
      );
      return reply.code(201).send(result.rows[0]);
    } catch (e: any) {
      if (e.code === "23505") return reply.code(409).send({ error: "slug already in use" });
      throw e;
    }
  });

  app.patch("/api/tenants/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = updateSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    const fields = parsed.data;
    if (Object.keys(fields).length === 0) return reply.code(400).send({ error: "no fields to update" });

    const setClauses = Object.keys(fields).map((key, i) => `${key} = $${i + 2}`);
    const values = Object.values(fields);
    const result = await pool.query(
      `UPDATE tenants SET ${setClauses.join(", ")} WHERE id = $1 RETURNING *`,
      [id, ...values]
    );
    if (result.rowCount === 0) return reply.code(404).send({ error: "tenant not found" });
    return result.rows[0];
  });

  app.delete("/api/tenants/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const result = await pool.query(
      "UPDATE tenants SET deactivated_at = now() WHERE id = $1 AND deactivated_at IS NULL RETURNING *",
      [id]
    );
    if (result.rowCount === 0) return reply.code(404).send({ error: "tenant not found or already inactive" });
    return result.rows[0];
  });
}
