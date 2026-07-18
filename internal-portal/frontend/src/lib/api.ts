const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:4000";

export type Tenant = {
  id: string;
  name: string;
  slug: string;
  created_at: string;
  deactivated_at: string | null;
};

export type Region = {
  id: string;
  tenant_id: string;
  name: string;
  created_at: string;
  deactivated_at: string | null;
};

export type Site = {
  id: string;
  tenant_id: string;
  region_id: string | null;
  name: string;
  created_at: string;
  deactivated_at: string | null;
};

export type MachineType = {
  id: string;
  key: string;
  name: string;
  batch_cycle_ticks: number | null;
};

export const METRIC_KINDS = ["analog", "state", "cycle_edge", "cycle_trend"] as const;
export type MetricKind = (typeof METRIC_KINDS)[number];

// Matches machine_type_metrics' raw DB columns (routes return `RETURNING *`/`SELECT *`).
// Simulation-only fields (nominal/variance/group_name/edge/trend_from/trend_to/noise)
// are what mock-data-generator reads over GET /api/registry — see routes/registry.ts.
export type MachineTypeMetric = {
  id: string;
  machine_type_id: string;
  metric_id: string;
  kind: MetricKind;
  unit: string;
  min: number;
  max: number;
  nominal: number | null;
  variance: number | null;
  group_name: string | null;
  edge: "start" | "end" | null;
  trend_from: string | null;
  trend_to: string | null;
  noise: number;
};

type MetricInputBase = { metric_id: string; unit: string; min: number; max: number };

export type CreateMetricInput =
  | (MetricInputBase & { kind?: "analog"; nominal: number; variance: number })
  | (MetricInputBase & { kind: "state"; group: string })
  | (MetricInputBase & { kind: "cycle_edge"; edge: "start" | "end" })
  | (MetricInputBase & { kind: "cycle_trend"; trend_from: number | string; trend_to: number | string; noise?: number });

export type Device = {
  id: string;
  tenant_id: string;
  site_id: string;
  node_id: string;
  machine_type_id: string;
  name: string;
  interval_seconds: number;
  enabled: boolean;
  created_at: string;
  deactivated_at: string | null;
};

export const USER_ROLES = ["platform_admin", "org_admin", "regional_manager", "site_manager", "operator"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export type MeridianUser = {
  id: string;
  idp_subject: string;
  tenant_id: string | null;
  email: string;
  display_name: string;
  role: UserRole;
  created_at: string;
  deactivated_at: string | null;
};

export type UserGrant = {
  id: string;
  user_id: string;
  tenant_scope_id: string | null;
  region_scope_id: string | null;
  site_scope_id: string | null;
  created_at: string;
};

export class ApiError extends Error {
  status: number;
  body: unknown;

  constructor(status: number, body: unknown) {
    super(`API error ${status}`);
    this.status = status;
    this.body = body;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: "include", // send/receive the httpOnly portal_session cookie
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  const body = await res.json().catch(() => undefined);
  if (!res.ok) throw new ApiError(res.status, body);
  return body as T;
}

/**
 * Turns a caught error into a message worth showing a user — the actual
 * status + server-provided reason, not a generic guess. A network/CORS
 * failure (fetch throws before a response exists) is reported as such
 * instead of being indistinguishable from a 400/409 validation error.
 */
export function apiErrorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    const body = err.body as { error?: unknown } | undefined;
    const reason =
      typeof body?.error === "string"
        ? body.error
        : body?.error
          ? JSON.stringify(body.error)
          : undefined;
    return reason ? `${err.status}: ${reason}` : `Request failed (${err.status})`;
  }
  if (err instanceof TypeError) {
    // fetch() throws a bare TypeError for network/CORS failures — no status, no response
    return "Network or CORS error — the request never reached the server. Check the browser console/Network tab.";
  }
  return err instanceof Error ? err.message : "Unknown error";
}

export const api = {
  auth: {
    me: () => request<{ id: string; username: string }>("/api/auth/me"),
    login: (username: string, password: string) =>
      request<{ id: string; username: string }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ username, password }),
      }),
    logout: () => request<{ ok: true }>("/api/auth/logout", { method: "POST" }),
    changePassword: (currentPassword: string, newPassword: string) =>
      request<{ ok: true }>("/api/auth/password", {
        method: "POST",
        body: JSON.stringify({ currentPassword, newPassword }),
      }),
  },
  tenants: {
    list: () => request<Tenant[]>("/api/tenants"),
    get: (id: string) => request<Tenant>(`/api/tenants/${id}`),
    create: (data: { name: string; slug: string }) =>
      request<Tenant>("/api/tenants", { method: "POST", body: JSON.stringify(data) }),
    deactivate: (id: string) => request<Tenant>(`/api/tenants/${id}`, { method: "DELETE" }),
  },
  regions: {
    list: (tenantId: string) => request<Region[]>(`/api/tenants/${tenantId}/regions`),
    create: (tenantId: string, data: { name: string }) =>
      request<Region>(`/api/tenants/${tenantId}/regions`, { method: "POST", body: JSON.stringify(data) }),
  },
  sites: {
    list: (tenantId: string) => request<Site[]>(`/api/tenants/${tenantId}/sites`),
    create: (tenantId: string, data: { name: string; region_id?: string | null }) =>
      request<Site>(`/api/tenants/${tenantId}/sites`, { method: "POST", body: JSON.stringify(data) }),
  },
  machineTypes: {
    list: () => request<MachineType[]>("/api/machine-types"),
    create: (data: { key: string; name: string; batch_cycle_ticks?: number }) =>
      request<MachineType>("/api/machine-types", { method: "POST", body: JSON.stringify(data) }),
    update: (id: string, data: { name?: string; batch_cycle_ticks?: number | null }) =>
      request<MachineType>(`/api/machine-types/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    metrics: {
      list: (machineTypeId: string) => request<MachineTypeMetric[]>(`/api/machine-types/${machineTypeId}/metrics`),
      create: (machineTypeId: string, data: CreateMetricInput) =>
        request<MachineTypeMetric>(`/api/machine-types/${machineTypeId}/metrics`, {
          method: "POST",
          body: JSON.stringify(data),
        }),
      remove: (id: string) => request<MachineTypeMetric>(`/api/machine-type-metrics/${id}`, { method: "DELETE" }),
    },
  },
  devices: {
    list: (tenantId: string) => request<Device[]>(`/api/tenants/${tenantId}/devices`),
    create: (
      tenantId: string,
      data: { site_id: string; node_id: string; machine_type_id: string; name: string; interval_seconds: number }
    ) => request<Device>(`/api/tenants/${tenantId}/devices`, { method: "POST", body: JSON.stringify(data) }),
    setEnabled: (id: string, enabled: boolean) =>
      request<Device>(`/api/devices/${id}`, { method: "PATCH", body: JSON.stringify({ enabled }) }),
  },
  users: {
    list: (tenantId?: string) => request<MeridianUser[]>(tenantId ? `/api/users?tenant_id=${tenantId}` : "/api/users"),
    get: (id: string) => request<MeridianUser>(`/api/users/${id}`),
    create: (data: { idp_subject: string; tenant_id?: string | null; email: string; display_name: string; role: UserRole }) =>
      request<MeridianUser>("/api/users", { method: "POST", body: JSON.stringify(data) }),
    update: (id: string, data: Partial<{ email: string; display_name: string; role: UserRole }>) =>
      request<MeridianUser>(`/api/users/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    deactivate: (id: string) => request<MeridianUser>(`/api/users/${id}`, { method: "DELETE" }),
    grants: {
      list: (userId: string) => request<UserGrant[]>(`/api/users/${userId}/grants`),
      create: (userId: string, data: { tenant_scope_id?: string; region_scope_id?: string; site_scope_id?: string }) =>
        request<UserGrant>(`/api/users/${userId}/grants`, { method: "POST", body: JSON.stringify(data) }),
      remove: (grantId: string) => request<UserGrant>(`/api/grants/${grantId}`, { method: "DELETE" }),
    },
  },
};
