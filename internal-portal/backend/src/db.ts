import { Pool } from "pg";

export function createPool(): Pool {
  const password = process.env.PLATFORM_DB_PASSWORD;
  if (!password) {
    throw new Error("PLATFORM_DB_PASSWORD env var is required — never hardcode secrets");
  }
  return new Pool({
    host: process.env.PLATFORM_DB_HOST ?? "postgres",
    port: Number(process.env.PLATFORM_DB_PORT ?? 5432),
    database: process.env.PLATFORM_DB_NAME ?? "meridian",
    user: process.env.PLATFORM_DB_USER ?? "meridian",
    password,
  });
}
