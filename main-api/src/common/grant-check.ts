import type { AuthenticatedUser, ResourceScopeChain } from '../auth/types';

// Shared by TenancyGuard (single-resource routes via @ScopedBy) and any
// handler that has to check multiple resources itself (e.g. process-runs
// compare, which takes a list of ids in a query param — no single path
// param for @ScopedBy to key off).
export function isWithinGrant(user: AuthenticatedUser, chain: ResourceScopeChain): boolean {
  if (user.role === 'platform_admin') return true;
  if (chain.tenantId !== user.tenantId) return false;
  return user.grants.some((g) => {
    if (g.tenantScopeId) return true; // org_admin: whole tenant
    if (g.regionScopeId) return chain.regionId === g.regionScopeId;
    if (g.siteScopeId) return chain.siteId === g.siteScopeId;
    return false;
  });
}
