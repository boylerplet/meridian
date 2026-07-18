import { useQuery } from '@tanstack/react-query'

import { useAuth } from '@/context/AuthContext'
import { api } from '@/lib/api'

/**
 * Phase 1 scope is Site-only (frontend-requirements.md) — Region/Org
 * dashboards aren't built this pass. A Site Manager/Operator's grant carries
 * their home site directly; org_admin/regional_manager/platform_admin have
 * no single "current site" in this build (their home level is Region/Org,
 * deferred) — pages handle `undefined` by showing a plain explanatory message.
 */
export function useCurrentSiteId(): string | undefined {
  const { user } = useAuth()
  return user?.grants.find((g) => g.siteScopeId)?.siteScopeId ?? undefined
}

export function useSite(siteId: string | undefined) {
  return useQuery({
    queryKey: ['site', siteId],
    queryFn: () => api.org.sites.get(siteId!),
    enabled: !!siteId,
  })
}

export function useSiteDevices(siteId: string | undefined) {
  return useQuery({
    queryKey: ['site', siteId, 'devices'],
    queryFn: () => api.org.sites.devices(siteId!),
    enabled: !!siteId,
  })
}

export function useTenant(tenantId: string | null | undefined) {
  return useQuery({
    queryKey: ['tenant', tenantId],
    queryFn: () => api.org.tenants.get(tenantId!),
    enabled: !!tenantId,
  })
}

export function useMachineTypes() {
  return useQuery({ queryKey: ['machine-types'], queryFn: api.org.machineTypes.list })
}
