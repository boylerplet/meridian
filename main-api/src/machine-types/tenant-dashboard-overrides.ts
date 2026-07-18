import type { DashboardConfig } from './types';

/**
 * Per-tenant dashboard-config overrides — code-based for now, deliberately.
 * The real customizable shape (who edits it, where it lives) isn't solidified
 * yet; see main-api-requirements.md's "not yet decided: exact dashboard_configs
 * shape". Keying this off (tenantSlug, machineTypeKey) here, in one place,
 * keeps the interface MachineTypeRegistry.getDashboardConfig() exposes
 * identical to what a future DB-backed version would need — swapping this
 * Map for a Postgres-backed lookup later is a contained change to this file
 * and MachineTypeRegistry, not a rewrite of any caller.
 *
 * Empty today — no tenant has a custom dashboard yet. Add entries as real
 * per-client customization requests come in, e.g.:
 *   'assam-tea-estates:tea_withering': { kpiBlockLabel: '...', charts: [...] },
 */
export const TENANT_DASHBOARD_OVERRIDES: Record<string, DashboardConfig> = {};

export function tenantOverrideKey(tenantSlug: string, machineTypeKey: string): string {
  return `${tenantSlug}:${machineTypeKey}`;
}
