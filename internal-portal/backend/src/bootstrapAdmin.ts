import bcrypt from "bcryptjs";
import type { Pool } from "pg";

/**
 * If portal_users is empty (fresh DB), create the first admin account from
 * env vars so there's a way to log in at all. Not run again once any
 * portal_users row exists — change the password via the app after first login.
 */
export async function bootstrapAdminIfNeeded(pool: Pool, logger: { warn: (msg: string) => void; info: (msg: string) => void }) {
  const { rows } = await pool.query("SELECT count(*)::int AS count FROM portal_users");
  if (rows[0].count > 0) return;

  const username = process.env.PORTAL_ADMIN_USERNAME;
  const password = process.env.PORTAL_ADMIN_PASSWORD;
  if (!username || !password) {
    logger.warn(
      "portal_users is empty and PORTAL_ADMIN_USERNAME/PORTAL_ADMIN_PASSWORD are not set — no one will be able to log in."
    );
    return;
  }

  const passwordHash = await bcrypt.hash(password, 12);
  await pool.query("INSERT INTO portal_users (username, password_hash) VALUES ($1, $2)", [username, passwordHash]);
  logger.info(`Bootstrapped initial portal admin user '${username}' — change this password after first login.`);
}
