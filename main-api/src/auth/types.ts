// A verifier only proves identity (a stable subject id) — never tenant/role.
// Those are always resolved the same way afterwards, by looking up
// users.idp_subject = sub, regardless of which verifier produced the token.
// This is what keeps "swap StubTokenVerifier for a real OidcTokenVerifier
// later" a one-class change: nothing downstream ever branches on which
// verifier authenticated the request.
export interface VerifiedIdentity {
  sub: string;
}

export interface AuthTokenVerifier {
  verify(token: string): Promise<VerifiedIdentity>;
}

export type UserRole = 'platform_admin' | 'org_admin' | 'regional_manager' | 'site_manager' | 'operator';

export interface UserGrant {
  tenantScopeId: string | null;
  regionScopeId: string | null;
  siteScopeId: string | null;
}

export interface AuthenticatedUser {
  userId: string;
  tenantId: string | null; // null only for platform_admin
  role: UserRole;
  email: string;
  displayName: string;
  grants: UserGrant[];
}

// Resolved tenant/region/site chain for whatever resource a route's
// @ScopedBy() param points at — used by TenancyGuard to check the caller's
// grants against the actual resource, not just a tenant_id match.
export interface ResourceScopeChain {
  tenantId: string;
  regionId: string | null;
  siteId: string | null;
}
