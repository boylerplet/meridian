import type {
  Alarm,
  AlarmRule,
  DashboardConfig,
  Device,
  KpiCard,
  MachineType,
  MachineTypeMetricRange,
  MeUser,
  ProcessRun,
  ProcessRunCompareSeries,
  Region,
  Resolution,
  Site,
  SiteKpiBlock,
  Tenant,
  TelemetryCurrentEntry,
  TelemetryPoint,
  UserRole,
} from '@/lib/types'

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:4100'
const TOKEN_KEY = 'meridian_token'

export function getToken(): string | null {
  return sessionStorage.getItem(TOKEN_KEY)
}
export function setToken(token: string): void {
  sessionStorage.setItem(TOKEN_KEY, token)
}
export function clearToken(): void {
  sessionStorage.removeItem(TOKEN_KEY)
}

export class ApiError extends Error {
  status: number
  body: unknown
  constructor(status: number, body: unknown) {
    super(`API error ${status}`)
    this.status = status
    this.body = body
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getToken()
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init?.headers,
    },
  })
  const body = await res.json().catch(() => undefined)
  if (!res.ok) throw new ApiError(res.status, body)
  return body as T
}

async function requestText(path: string, init?: RequestInit): Promise<string> {
  const token = getToken()
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...init?.headers },
  })
  if (!res.ok) throw new ApiError(res.status, await res.json().catch(() => undefined))
  return res.text()
}

/** Same shape/intent as internal-portal's apiErrorMessage — real server reason vs. a bare network/CORS failure. */
export function apiErrorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    const body = err.body as { message?: unknown } | undefined
    const reason = typeof body?.message === 'string' ? body.message : body?.message ? JSON.stringify(body.message) : undefined
    return reason ? `${err.status}: ${reason}` : `Request failed (${err.status})`
  }
  if (err instanceof TypeError) {
    return 'Network or CORS error — the request never reached the server.'
  }
  return err instanceof Error ? err.message : 'Unknown error'
}

function qs(params: Record<string, string | number | undefined>): string {
  const usp = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined) usp.set(k, String(v))
  const s = usp.toString()
  return s ? `?${s}` : ''
}

export type DevLoginInput = {
  email: string
  role: UserRole
  displayName?: string
  tenantSlug?: string
  regionId?: string
  siteId?: string
}

export const api = {
  auth: {
    devLogin: (data: DevLoginInput) =>
      request<{ token: string }>('/auth/dev-login', { method: 'POST', body: JSON.stringify(data) }),
    me: () => request<MeUser>('/auth/me'),
  },
  org: {
    tenants: {
      list: () => request<Tenant[]>('/tenants'),
      get: (id: string) => request<Tenant>(`/tenants/${id}`),
      regions: (id: string) => request<Region[]>(`/tenants/${id}/regions`),
      sites: (id: string) => request<Site[]>(`/tenants/${id}/sites`),
    },
    regions: {
      get: (id: string) => request<Region>(`/regions/${id}`),
      sites: (id: string) => request<Site[]>(`/regions/${id}/sites`),
    },
    sites: {
      get: (id: string) => request<Site>(`/sites/${id}`),
      devices: (id: string) => request<Device[]>(`/sites/${id}/devices`),
    },
    devices: {
      get: (id: string) => request<Device>(`/devices/${id}`),
    },
    machineTypes: {
      list: () => request<MachineType[]>('/machine-types'),
      metrics: (id: string) => request<MachineTypeMetricRange[]>(`/machine-types/${id}/metrics`),
    },
  },
  telemetry: {
    current: (deviceId: string) => request<TelemetryCurrentEntry[]>(`/devices/${deviceId}/telemetry/current`),
    series: (deviceId: string, params: { metric: string; from: string; to: string; resolution?: Resolution }) =>
      request<TelemetryPoint[]>(`/devices/${deviceId}/telemetry/series${qs(params)}`),
  },
  kpis: {
    device: (deviceId: string) => request<KpiCard[]>(`/devices/${deviceId}/kpis`),
    site: (siteId: string) => request<SiteKpiBlock[]>(`/sites/${siteId}/kpis`),
  },
  dashboardConfig: {
    get: (machineTypeId: string) => request<DashboardConfig>(`/machine-types/${machineTypeId}/dashboard-config`),
  },
  alarms: {
    rules: () => request<AlarmRule[]>('/alarm-rules'),
    rule: (id: string) => request<AlarmRule>(`/alarm-rules/${id}`),
    listForSite: (
      siteId: string,
      params: { severity?: string; status?: string; deviceId?: string; machineType?: string; from?: string; to?: string } = {}
    ) => request<Alarm[]>(`/sites/${siteId}/alarms${qs(params)}`),
    listForDevice: (deviceId: string) => request<Alarm[]>(`/devices/${deviceId}/alarms`),
    get: (id: string) => request<Alarm>(`/alarms/${id}`),
    acknowledge: (id: string) => request<Alarm>(`/alarms/${id}/acknowledge`, { method: 'PATCH' }),
    resolve: (id: string) => request<Alarm>(`/alarms/${id}/resolve`, { method: 'PATCH' }),
  },
  processRuns: {
    listForSite: (siteId: string, params: { status?: string; deviceId?: string; from?: string; to?: string } = {}) =>
      request<ProcessRun[]>(`/sites/${siteId}/process-runs${qs(params)}`),
    listForDevice: (deviceId: string) => request<ProcessRun[]>(`/devices/${deviceId}/process-runs`),
    compare: (ids: string[], metric: string) =>
      request<ProcessRunCompareSeries[]>(`/process-runs/compare${qs({ ids: ids.join(','), metric })}`),
    get: (id: string) => request<ProcessRun>(`/process-runs/${id}`),
    annotate: (id: string, operator: string) =>
      request<ProcessRun>(`/process-runs/${id}`, { method: 'PATCH', body: JSON.stringify({ operator }) }),
  },
  reports: {
    exportDevice: (deviceId: string, date: string) => requestText(`/reports/telemetry-export${qs({ deviceId, date })}`),
    exportSite: (siteId: string, from: string, to: string, machineType?: string) =>
      requestText(`/sites/${siteId}/telemetry-export${qs({ from, to, machineType })}`),
    auditLog: (params: { scopeType?: string; scopeId?: string; from?: string; to?: string } = {}) =>
      request<unknown[]>(`/audit-log${qs(params)}`),
  },
}
