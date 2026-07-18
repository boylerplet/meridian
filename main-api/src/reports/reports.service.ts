import { Inject, Injectable } from '@nestjs/common';
import type { Pool } from 'pg';

import { PLATFORM_DB_POOL } from '../database/database.constants';
import { TelemetryService } from '../telemetry/telemetry.service';
import { toCsv } from './csv';
import type { AuditLogQueryDto } from './reports.dto';

@Injectable()
export class ReportsService {
  constructor(
    @Inject(PLATFORM_DB_POOL) private readonly pool: Pool,
    private readonly telemetry: TelemetryService,
  ) {}

  /** Single device, single day, full raw (not aggregated) telemetry — the Reports page's one action. */
  async exportDeviceDay(deviceId: string, date: string, userId: string, tenantId: string): Promise<string> {
    const from = `${date}T00:00:00.000Z`;
    const to = `${date}T23:59:59.999Z`;
    const rows = await this.telemetry.getRawRange(deviceId, from, to);
    const csv = toCsv(
      ['time', 'metric_id', 'value', 'flagged'],
      rows.map((r) => [r.time, r.metricId, r.value, r.flagged]),
    );
    await this.writeAuditLog(tenantId, userId, 'export_telemetry_csv', 'device', deviceId, rows.length, { date });
    return csv;
  }

  /** Site-scoped, range + optional machine-type filter — the Site Dashboard's export action. */
  async exportSiteRange(
    siteId: string,
    from: string,
    to: string,
    machineType: string | undefined,
    userId: string,
    tenantId: string,
  ): Promise<string> {
    const devicesResult = machineType
      ? await this.pool.query(
          `SELECT d.id FROM devices d JOIN machine_types mt ON mt.id = d.machine_type_id
           WHERE d.site_id = $1 AND mt.key = $2 AND d.deactivated_at IS NULL`,
          [siteId, machineType],
        )
      : await this.pool.query(`SELECT id FROM devices WHERE site_id = $1 AND deactivated_at IS NULL`, [siteId]);

    const allRows: (string | number | boolean | null)[][] = [];
    for (const device of devicesResult.rows) {
      const rows = await this.telemetry.getRawRange(device.id, from, to);
      for (const r of rows) allRows.push([device.id, r.time, r.metricId, r.value, r.flagged]);
    }
    const csv = toCsv(['device_id', 'time', 'metric_id', 'value', 'flagged'], allRows);
    await this.writeAuditLog(tenantId, userId, 'export_telemetry_csv', 'site', siteId, allRows.length, {
      from,
      to,
      machineType: machineType ?? null,
    });
    return csv;
  }

  /** null tenantId = unrestricted (platform_admin only — every other caller is always scoped to their own tenant). */
  async queryAuditLog(tenantId: string | null, filters: AuditLogQueryDto) {
    const conditions: string[] = [];
    const values: unknown[] = [];
    if (tenantId) {
      values.push(tenantId);
      conditions.push(`tenant_id = $${values.length}`);
    }
    if (filters.scopeType) {
      values.push(filters.scopeType);
      conditions.push(`scope_type = $${values.length}`);
    }
    if (filters.scopeId) {
      values.push(filters.scopeId);
      conditions.push(`scope_id = $${values.length}`);
    }
    if (filters.from) {
      values.push(filters.from);
      conditions.push(`created_at >= $${values.length}`);
    }
    if (filters.to) {
      values.push(filters.to);
      conditions.push(`created_at <= $${values.length}`);
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    // No pagination yet in V1 — a flat cap keeps this from ever returning an
    // unbounded result set; revisit if/when the Admin Panel actually needs paging.
    const r = await this.pool.query(`SELECT * FROM audit_log ${where} ORDER BY created_at DESC LIMIT 200`, values);
    return r.rows;
  }

  private async writeAuditLog(
    tenantId: string,
    userId: string,
    action: string,
    scopeType: string,
    scopeId: string,
    rowCount: number,
    metadata: Record<string, unknown>,
  ): Promise<void> {
    await this.pool.query(
      `INSERT INTO audit_log (tenant_id, user_id, action, scope_type, scope_id, row_count, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [tenantId, userId, action, scopeType, scopeId, rowCount, JSON.stringify(metadata)],
    );
  }
}
