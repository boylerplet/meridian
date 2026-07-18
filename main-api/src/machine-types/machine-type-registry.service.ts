import { Inject, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import type { Pool } from 'pg';

import { PLATFORM_DB_POOL } from '../database/database.constants';
import { MACHINE_TYPE_EXTENSIONS } from './machine-type.constants';
import { TENANT_DASHBOARD_OVERRIDES, tenantOverrideKey } from './tenant-dashboard-overrides';
import type { DashboardConfig, KpiCard, MachineTypeExtension } from './types';

@Injectable()
export class MachineTypeRegistry implements OnModuleInit {
  private byKey = new Map<string, MachineTypeExtension>();

  constructor(
    @Inject(MACHINE_TYPE_EXTENSIONS) private readonly extensions: MachineTypeExtension[],
    @Inject(PLATFORM_DB_POOL) private readonly pool: Pool,
  ) {}

  onModuleInit(): void {
    for (const ext of this.extensions) this.byKey.set(ext.machineTypeKey, ext);
  }

  get(machineTypeKey: string): MachineTypeExtension | undefined {
    return this.byKey.get(machineTypeKey);
  }

  all(): MachineTypeExtension[] {
    return [...this.byKey.values()];
  }

  async getDeviceKpis(deviceId: string): Promise<KpiCard[]> {
    const r = await this.pool.query(
      `SELECT mt.key FROM devices d JOIN machine_types mt ON mt.id = d.machine_type_id WHERE d.id = $1`,
      [deviceId],
    );
    if (!r.rows[0]) throw new NotFoundException();
    const ext = this.get(r.rows[0].key);
    if (!ext?.kpiProvider) return [];
    return ext.kpiProvider.getDeviceKpis(deviceId);
  }

  async getSiteKpis(siteId: string): Promise<{ machineType: string; kpis: KpiCard[] }[]> {
    const r = await this.pool.query(
      `SELECT d.id, mt.key
       FROM devices d JOIN machine_types mt ON mt.id = d.machine_type_id
       WHERE d.site_id = $1 AND d.deactivated_at IS NULL`,
      [siteId],
    );
    const deviceIdsByType = new Map<string, string[]>();
    for (const row of r.rows) {
      const list = deviceIdsByType.get(row.key) ?? [];
      list.push(row.id);
      deviceIdsByType.set(row.key, list);
    }

    const blocks: { machineType: string; kpis: KpiCard[] }[] = [];
    for (const [key, deviceIds] of deviceIdsByType) {
      const ext = this.get(key);
      if (!ext?.kpiProvider) continue;
      blocks.push({ machineType: key, kpis: await ext.kpiProvider.getSiteKpis(siteId, deviceIds) });
    }
    return blocks;
  }

  // tenantId is optional so unauthenticated/global lookups (if any ever exist)
  // still get the machine-type default — every real caller today (see
  // machine-type.controller.ts) passes the caller's own tenantId.
  async getDashboardConfig(machineTypeId: string, tenantId?: string): Promise<DashboardConfig> {
    const mtResult = await this.pool.query(`SELECT key FROM machine_types WHERE id = $1`, [machineTypeId]);
    if (!mtResult.rows[0]) throw new NotFoundException();
    const key = mtResult.rows[0].key;

    if (tenantId) {
      const tenantResult = await this.pool.query(`SELECT slug FROM tenants WHERE id = $1`, [tenantId]);
      const tenantSlug: string | undefined = tenantResult.rows[0]?.slug;
      if (tenantSlug) {
        const override = TENANT_DASHBOARD_OVERRIDES[tenantOverrideKey(tenantSlug, key)];
        if (override) return override;
      }
    }

    const ext = this.get(key);
    if (ext?.dashboardConfigProvider) return ext.dashboardConfigProvider.getDashboardConfig();

    // Generic fallback for a machine type with no registered extension —
    // every metric as a line chart, no KPI blocks. Onboarding a simple new
    // machine type (metrics only, no bespoke logic) still gets *a*
    // dashboard, with zero backend code.
    const metricsResult = await this.pool.query(
      `SELECT metric_id, unit FROM machine_type_metrics WHERE machine_type_id = $1 ORDER BY metric_id`,
      [machineTypeId],
    );
    return {
      kpiBlockLabel: key,
      charts: metricsResult.rows.map((row) => ({
        metricId: row.metric_id,
        label: row.metric_id,
        unit: row.unit,
        chartType: 'line' as const,
      })),
    };
  }
}
