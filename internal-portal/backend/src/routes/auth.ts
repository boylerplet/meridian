import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import bcrypt from "bcryptjs";
import { z } from "zod";

import { requireAuth, SESSION_COOKIE, type JwtPayload } from "../auth.js";

const loginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8),
});

const COOKIE_OPTS = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: 60 * 60 * 12, // 12h, matches the JWT's own expiry
};

export function registerAuthRoutes(app: FastifyInstance, pool: Pool): void {
  app.post("/api/auth/login", async (request, reply) => {
    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    const { username, password } = parsed.data;

    const result = await pool.query("SELECT id, username, password_hash FROM portal_users WHERE username = $1", [username]);
    if (result.rowCount === 0) return reply.code(401).send({ error: "invalid username or password" });

    const user = result.rows[0];
    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) return reply.code(401).send({ error: "invalid username or password" });

    const token = app.jwt.sign({ sub: user.id, username: user.username } satisfies JwtPayload, { expiresIn: "12h" });
    reply.setCookie(SESSION_COOKIE, token, COOKIE_OPTS);
    return { id: user.id, username: user.username };
  });

  app.post("/api/auth/logout", async (_request, reply) => {
    reply.clearCookie(SESSION_COOKIE, { path: "/" });
    return { ok: true };
  });

  app.get("/api/auth/me", { preHandler: requireAuth }, async (request) => {
    const payload = request.user as JwtPayload;
    return { id: payload.sub, username: payload.username };
  });

  app.post("/api/auth/password", { preHandler: requireAuth }, async (request, reply) => {
    const parsed = changePasswordSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    const payload = request.user as JwtPayload;

    const result = await pool.query("SELECT password_hash FROM portal_users WHERE id = $1", [payload.sub]);
    if (result.rowCount === 0) return reply.code(404).send({ error: "user not found" });

    const valid = await bcrypt.compare(parsed.data.currentPassword, result.rows[0].password_hash);
    if (!valid) return reply.code(401).send({ error: "current password is incorrect" });

    const newHash = await bcrypt.hash(parsed.data.newPassword, 12);
    await pool.query("UPDATE portal_users SET password_hash = $1 WHERE id = $2", [newHash, payload.sub]);
    return { ok: true };
  });
}
