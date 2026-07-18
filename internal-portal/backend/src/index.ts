import Fastify from "fastify";
import cors from "@fastify/cors";
import cookie from "@fastify/cookie";
import jwt from "@fastify/jwt";

import { createPool } from "./db.js";
import { requireAuth, SESSION_COOKIE } from "./auth.js";
import { bootstrapAdminIfNeeded } from "./bootstrapAdmin.js";
import { registerAuthRoutes } from "./routes/auth.js";
import { registerTenantRoutes } from "./routes/tenants.js";
import { registerRegionRoutes } from "./routes/regions.js";
import { registerSiteRoutes } from "./routes/sites.js";
import { registerMachineTypeRoutes } from "./routes/machineTypes.js";
import { registerDeviceRoutes } from "./routes/devices.js";
import { registerUserRoutes } from "./routes/users.js";
import { registerRegistryRoute } from "./routes/registry.js";

const app = Fastify({ logger: true });
const pool = createPool();

async function main() {
  const jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret) throw new Error("JWT_SECRET env var is required — never hardcode secrets");

  await app.register(cors, {
    origin: process.env.FRONTEND_ORIGIN ?? "http://localhost:5173",
    credentials: true, // required for the httpOnly session cookie to be sent cross-origin
  });
  await app.register(cookie);
  await app.register(jwt, {
    secret: jwtSecret,
    cookie: { cookieName: SESSION_COOKIE, signed: false },
  });

  await bootstrapAdminIfNeeded(pool, app.log);

  app.get("/health", async () => ({ status: "ok" }));

  registerAuthRoutes(app, pool);
  // Registry route has its own machine-to-machine auth (API key), not staff login.
  registerRegistryRoute(app, pool);

  // Everything else requires a logged-in portal staff session.
  await app.register(async (protectedApp) => {
    protectedApp.addHook("preHandler", requireAuth);
    registerTenantRoutes(protectedApp, pool);
    registerRegionRoutes(protectedApp, pool);
    registerSiteRoutes(protectedApp, pool);
    registerMachineTypeRoutes(protectedApp, pool);
    registerDeviceRoutes(protectedApp, pool);
    registerUserRoutes(protectedApp, pool);
  });

  const port = Number(process.env.PORT ?? 4000);
  const host = process.env.HOST ?? "0.0.0.0";
  await app.listen({ port, host });
}

main().catch((err) => {
  app.log.error(err);
  process.exit(1);
});
