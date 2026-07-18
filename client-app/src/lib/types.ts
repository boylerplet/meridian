// Shapes mirror main-api's actual responses (see main-api/src/**/*.controller.ts,
// *.dto.ts) — not invented against a hypothetical API.

export const USER_ROLES = ['platform_admin', 'org_admin', 'regional_manager', 'site_manager', 'operator'] as const
export type UserRole = (typeof USER_ROLES)[number]

export type UserGrant = { tenantScopeId: string | null; regionScopeId: string | null; siteScopeId: string | null }

export type MeUser = {
  id: string
  email: string
  displayName: string
  role: UserRole
  tenantId: string | null
  grants: UserGrant[]
}

export type Tenant = { id: string; name: string; slug: string; created_at: string }
export type Region = { id: string; tenant_id: string; name: string; created_at: string }
export type Site = { id: string; tenant_id: string; region_id: string | null; name: string; created_at: string }
export type Device = {
  id: string
  tenant_id: string
  site_id: string
  node_id: string
  machine_type: string
  name: string
  interval_seconds: number
  enabled: boolean
  created_at: string
}
export type MachineType = { id: string; key: string; name: string }
export type MachineTypeMetricRange = { metric_id: string; unit: string; min: number; max: number }

export type TelemetryPoint = { time: string; value: number | null }
// GET /devices/:id/telemetry/current returns an array (one entry per metric),
// not an object keyed by metric id — confirmed against the real response.
export type TelemetryCurrentEntry = { metricId: string; value: number | null; flagged: boolean; time: string }
export type Resolution = 'raw' | '5min' | 'hourly' | 'daily'

export type KpiCard = { key: string; label: string; value: number | string; unit?: string }
export type SiteKpiBlock = { machineType: string; kpis: KpiCard[] }

export type DashboardChart = { metricId: string; label: string; unit: string; chartType: 'line' | 'gauge' }
export type DashboardConfig = { kpiBlockLabel: string; charts: DashboardChart[] }

export type AlarmRule = {
  id: string
  machine_type_id: string
  metric_id: string
  condition: 'gt' | 'gte' | 'lt' | 'lte' | 'eq'
  threshold: number
  sustained_seconds: number
  severity: 'info' | 'warning' | 'critical'
  message_template: string
  enabled: boolean
}
export type Alarm = {
  id: string
  tenant_id: string
  device_id: string
  alarm_rule_id: string
  severity: 'info' | 'warning' | 'critical'
  status: 'open' | 'acknowledged' | 'resolved'
  message: string
  triggered_at: string
  acknowledged_at: string | null
  acknowledged_by: string | null
  resolved_at: string | null
  resolved_by: string | null
  metric_snapshot: Record<string, unknown> | null
}

export type ProcessRun = {
  id: string
  tenant_id: string
  device_id: string
  machine_type_id: string
  status: 'in_progress' | 'completed'
  started_at: string
  ended_at: string | null
  operator: string | null
  details: Record<string, unknown>
  created_at: string
}
export type ProcessRunComparePoint = { elapsedSeconds: number; value: number | null }
export type ProcessRunCompareSeries = { runId: string; deviceId: string; points: ProcessRunComparePoint[] }
