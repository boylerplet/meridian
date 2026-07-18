export interface KpiCard {
  key: string;
  label: string;
  value: number | string;
  unit?: string;
}

export interface KpiProvider {
  getDeviceKpis(deviceId: string): Promise<KpiCard[]>;
  getSiteKpis(siteId: string, deviceIds: string[]): Promise<KpiCard[]>;
}

export interface DashboardChart {
  metricId: string;
  label: string;
  unit: string;
  chartType: 'line' | 'gauge';
}

export interface DashboardConfig {
  kpiBlockLabel: string;
  charts: DashboardChart[];
}

export interface DashboardConfigProvider {
  getDashboardConfig(): DashboardConfig;
}

// Implemented for real in ProcessRunsModule (Phase 5) — declared here so
// every machine-type extension carries the same shape from the start.
// Blast Furnace's is a registered no-op (no batch-boundary signal exists for
// it yet), not an omission — ProcessRunsModule's cron can treat every
// registered type uniformly instead of branching on "does this type even
// have a detector."
export interface BatchDetector {
  runDetection(): Promise<void>;
}

export interface MachineTypeExtension {
  machineTypeKey: string;
  kpiProvider?: KpiProvider;
  batchDetector?: BatchDetector;
  dashboardConfigProvider?: DashboardConfigProvider;
}
