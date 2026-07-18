import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";

const ROLES = ["platform_admin", "org_admin", "regional_manager", "site_manager", "operator"] as const;

const createUserSchema = z
  .object({
    idp_subject: z.string().min(1),
    tenant_id: z.string().uuid().nullish(),
    email: z.string().email(),
    display_name: z.string().min(1),
    role: z.enum(ROLES),
  })
  .refine((data) => data.role === "platform_admin" || !!data.tenant_id, {
    message: "tenant_id is required for every role except platform_admin",
    path: ["tenant_id"],
  });

const updateUserSchema = z.object({
  email: z.string().email().optional(),
  display_name: z.string().min(1).optional(),
  role: z.enum(ROLES).optional(),
});

const createGrantSchema = z
  .object({
    tenant_scope_id: z.string().uuid().optional(),
    region_scope_id: z.string().uuid().optional(),
    site_scope_id: z.string().uuid().optional(),
  })
  .refine((data) => [data.tenant_scope_id, data.region_scope_id, data.site_scope_id].filter(Boolean).length === 1, {
    message: "exactly one of tenant_scope_id, region_scope_id, site_scope_id is required",
  });

// Manages the client-facing `users`/`user_grants` tables — main-website user
// creation, permission levels (role), and resource access (grants). This is
// distinct from portal_users (this app's own staff login) in routes/auth.ts.
export function registerUserRoutes(app: FastifyInstance, pool: Pool): void {
  app.get("/api/users", async (request) => {
    const { tenant_id } = request.query as { tenant_id?: string };
    if (tenant_id) {
      const result = await pool.query(
        "SELECT * FROM users WHERE tenant_id = $1 AND deactivated_at IS NULL ORDER BY display_name",
        [tenant_id]
      );
      return result.rows;
    }
    const result = await pool.query("SELECT * FROM users WHERE deactivated_at IS NULL ORDER BY display_name");
    return result.rows;
  });

  app.post("/api/users", async (request, reply) => {
    const parsed = createUserSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    const { idp_subject, tenant_id, email, display_name, role } = parsed.data;
    try {
      const result = await pool.query(
        `INSERT INTO users (idp_subject, tenant_id, email, display_name, role)
         VALUES ($1, $2, $3, $4, $5) RETURNING *`,
        [idp_subject, tenant_id ?? null, email, display_name, role]
      );
      return reply.code(201).send(result.rows[0]);
    } catch (e: any) {
      if (e.code === "23505") return reply.code(409).send({ error: "idp_subject already registered" });
      if (e.code === "23503") return reply.code(404).send({ error: "tenant not found" });
      if (e.code === "23514") return reply.code(400).send({ error: "tenant_id is required for every role except platform_admin" });
      throw e;
    }
  });

  app.get("/api/users/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const result = await pool.query("SELECT * FROM users WHERE id = $1", [id]);
    if (result.rowCount === 0) return reply.code(404).send({ error: "user not found" });
    return result.rows[0];
  });

  app.patch("/api/users/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = updateUserSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    const fields = parsed.data;
    if (Object.keys(fields).length === 0) return reply.code(400).send({ error: "no fields to update" });

    const setClauses = Object.keys(fields).map((key, i) => `${key} = $${i + 2}`);
    const values = Object.values(fields);
    try {
      const result = await pool.query(`UPDATE users SET ${setClauses.join(", ")} WHERE id = $1 RETURNING *`, [id, ...values]);
      if (result.rowCount === 0) return reply.code(404).send({ error: "user not found" });
      return result.rows[0];
    } catch (e: any) {
      if (e.code === "23514") return reply.code(400).send({ error: "tenant_id is required for every role except platform_admin" });
      throw e;
    }
  });

  app.delete("/api/users/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const result = await pool.query(
      "UPDATE users SET deactivated_at = now() WHERE id = $1 AND deactivated_at IS NULL RETURNING *",
      [id]
    );
    if (result.rowCount === 0) return reply.code(404).send({ error: "user not found or already inactive" });
    return result.rows[0];
  });

  app.get("/api/users/:id/grants", async (request) => {
    const { id } = request.params as { id: string };
    const result = await pool.query("SELECT * FROM user_grants WHERE user_id = $1 ORDER BY created_at", [id]);
    return result.rows;
  });

  app.post("/api/users/:id/grants", async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = createGrantSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    const { tenant_scope_id, region_scope_id, site_scope_id } = parsed.data;
    try {
      const result = await pool.query(
        `INSERT INTO user_grants (user_id, tenant_scope_id, region_scope_id, site_scope_id)
         VALUES ($1, $2, $3, $4) RETURNING *`,
        [id, tenant_scope_id ?? null, region_scope_id ?? null, site_scope_id ?? null]
      );
      return reply.code(201).send(result.rows[0]);
    } catch (e: any) {
      if (e.code === "23503") return reply.code(404).send({ error: "user or scope resource not found" });
      if (e.code === "23514") return reply.code(400).send({ error: "exactly one scope must be set" });
      throw e;
    }
  });

  app.delete("/api/grants/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const result = await pool.query("DELETE FROM user_grants WHERE id = $1 RETURNING *", [id]);
    if (result.rowCount === 0) return reply.code(404).send({ error: "grant not found" });
    return result.rows[0];
  });
}
