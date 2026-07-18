import { Inject, Injectable } from '@nestjs/common';
import type { Pool } from 'pg';

import { PLATFORM_DB_POOL } from '../../database/database.constants';
import { TelemetryService } from '../../telemetry/telemetry.service';
import type { KpiCard, KpiProvider } from '../types';

// All values are either a real current telemetry reading or a real count
// from process_runs — no invented "quality score" formula (no recipe/quality
// data model exists anywhere yet, see main-api-requirements.md). Process
// runs will be empty until Phase 5's batch-detection cron starts populating
// them, at which point batches_completed_today/active_batches/batch_elapsed
// start returning real numbers with no change needed here.
@Injectable()
export class TeaWitheringKpiProvider implements KpiProvider {
  constructor(
    private readonly telemetry: TelemetryService,
    @Inject(PLATFORM_DB_POOL) private readonly pool: Pool,
  ) {}

  async getDeviceKpis(deviceId: string): Promise<KpiCard[]> {
    const current = await this.telemetry.getCurrent(deviceId);
    const byMetric = new Map(current.map((c) => [c.metricId, c.value]));

    const openRun = await this.pool.query(
      `SELECT started_at FROM process_runs WHERE device_id = $1 AND status = 'in_progress'`,
      [deviceId],
    );
    const elapsedMin = openRun.rows[0]
      ? Math.round((Date.now() - new Date(openRun.rows[0].started_at).getTime()) / 60000)
      : 0;

    return [
      { key: 'current_moisture', label: 'Current Moisture', value: byMetric.get('current_moisture_pct') ?? '—', unit: '%' },
      { key: 'target_moisture', label: 'Target Moisture', value: byMetric.get('target_moisture_pct') ?? '—', unit: '%' },
      { key: 'batch_elapsed', label: 'Batch Elapsed', value: elapsedMin, unit: 'min' },
    ];
  }

  async getSiteKpis(_siteId: string, deviceIds: string[]): Promise<KpiCard[]> {
    if (deviceIds.length === 0) return [];

    const completedToday = await this.pool.query(
      `SELECT count(*) FROM process_runs
       WHERE device_id = ANY($1::uuid[]) AND status = 'completed' AND started_at >= date_trunc('day', now())`,
      [deviceIds],
    );
    const active = await this.pool.query(
      `SELECT count(*) FROM process_runs WHERE device_id = ANY($1::uuid[]) AND status = 'in_progress'`,
      [deviceIds],
    );

    return [
      { key: 'batches_completed_today', label: 'Batches Completed Today', value: Number(completedToday.rows[0].count) },
      { key: 'active_batches', label: 'Active Batches', value: Number(active.rows[0].count) },
    ];
  }
}
