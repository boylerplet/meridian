import type { FastifyReply, FastifyRequest } from "fastify";

/**
 * The registry endpoint is called machine-to-machine by data-ingestion-pipeline
 * (Python), which has no browser session to send a JWT cookie with — so it
 * gets its own, separate auth: a static shared-secret header, not the staff
 * login used everywhere else in this app.
 */
export async function requireRegistryApiKey(request: FastifyRequest, reply: FastifyReply) {
  const expected = process.env.REGISTRY_API_KEY;
  if (!expected) {
    reply.code(500).send({ error: "REGISTRY_API_KEY is not configured on the server" });
    return;
  }
  if (request.headers["x-api-key"] !== expected) {
    reply.code(401).send({ error: "invalid or missing X-API-Key" });
  }
}
