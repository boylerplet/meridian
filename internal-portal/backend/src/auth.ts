import type { FastifyReply, FastifyRequest } from "fastify";

export const SESSION_COOKIE = "portal_session";

export interface JwtPayload {
  sub: string; // portal_users.id
  username: string;
}

/** preHandler hook — attach to any route that requires a logged-in portal staff user. */
export async function requireAuth(request: FastifyRequest, reply: FastifyReply) {
  try {
    await request.jwtVerify();
  } catch {
    reply.code(401).send({ error: "not authenticated" });
  }
}
