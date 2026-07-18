import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Pool } from 'pg';

import { APP_CONFIG } from '../../config/config.constants';
import type { AppConfig } from '../../config/env.schema';
import { PLATFORM_DB_POOL, TIMESCALE_DB_POOL } from '../../database/database.constants';
import type { BatchDetector } from '../types';

const CYCLE_METRIC_IDS = ['current_moisture_pct', 'loadcell_1', 'loadcell_2', 'loadcell_3'];

/**
 * recipe_start/recipe_end are confirmed single-tick pulses (value = 1.0 only
 * on tick 0 / tick 179 of a 180-tick cycle, 0.0 otherwise — see
 * mock-data-generator's CycleDriver) — so pairing is a plain ordered walk,
 * no LAG/transition-detection query needed. The DB enforces "at most one
 * open run per device" (idx_process_runs_one_open_per_device), so a
 * recipe_start while one's already open is skipped (not force-closed) —
 * the stale run waits for its own recipe_end or manual correction via
 * PATCH /process-runs/:id.
 */
@Injectable()
export class TeaWitheringBatchDetector implements BatchDetector {
  private readonly logger = new Logger(TeaWitheringBatchDetector.name);

  constructor(
    @Inject(PLATFORM_DB_POOL) private readonly platformPool: Pool,
    @Inject(TIMESCALE_DB_POOL) private readonly timescalePool: Pool,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async runDetection(): Promise<void> {
    const devicesResult = await this.platformPool.query(
      `SELECT d.id, d.tenant_id, d.machine_type_id
       FROM devices d JOIN machine_types mt ON mt.id = d.machine_type_id
       WHERE mt.key = 'tea_withering' AND d.enabled = true AND d.deactivated_at IS NULL`,
    );
    for (const device of devicesResult.rows) {
      try {
        await this.detectForDevice(device.id, device.tenant_id, device.machine_type_id);
      } catch (err) {
        this.logger.error(`batch detection failed for device ${device.id}: ${String(err)}`);
      }
    }
  }

  private async detectForDevice(deviceId: string, tenantId: string, machineTypeId: string): Promise<void> {
    const openRunResult = await this.platformPool.query(
      `SELECT id, started_at FROM process_runs WHERE device_id = $1 AND status = 'in_progress'`,
      [deviceId],
    );
    let openRunId: string | null = openRunResult.rows[0]?.id ?? null;
    let openStartedAt: string | null = openRunResult.rows[0]?.started_at ?? null;

    let cursor: string;
    if (openStartedAt) {
      cursor = openStartedAt;
    } else {
      const lastResult = await this.platformPool.query(
        `SELECT max(ended_at) AS last FROM process_runs WHERE device_id = $1 AND status = 'completed'`,
        [deviceId],
      );
      cursor =
        lastResult.rows[0]?.last ??
        new Date(Date.now() - this.config.BATCH_DETECTOR_INITIAL_LOOKBACK_HOURS * 3_600_000).toISOString();
    }

    const eventsResult = await this.timescalePool.query(
      `SELECT time, metric_id FROM telemetry
       WHERE tenant_id = $1 AND device_id = $2
         AND metric_id IN ('recipe_start', 'recipe_end') AND value = 1.0 AND time > $3
       ORDER BY time ASC`,
      [tenantId, deviceId, cursor],
    );

    for (const event of eventsResult.rows) {
      if (event.metric_id === 'recipe_start') {
        if (openRunId) {
          this.logger.warn(
            `device ${deviceId}: recipe_start at ${event.time} while run ${openRunId} is still open — skipping, waiting for its recipe_end`,
          );
          continue;
        }
        const inserted = await this.platformPool.query(
          `INSERT INTO process_runs (tenant_id, device_id, machine_type_id, status, started_at)
           VALUES ($1, $2, $3, 'in_progress', $4) RETURNING id`,
          [tenantId, deviceId, machineTypeId, event.time],
        );
        openRunId = inserted.rows[0].id;
        openStartedAt = event.time;
      } else if (event.metric_id === 'recipe_end') {
        if (!openRunId || !openStartedAt) {
          this.logger.warn(`device ${deviceId}: recipe_end at ${event.time} with no open run — skipping`);
          continue;
        }
        const details = await this.buildDetails(deviceId, openStartedAt, event.time);
        await this.platformPool.query(
          `UPDATE process_runs SET status = 'completed', ended_at = $2, details = $3 WHERE id = $1`,
          [openRunId, event.time, JSON.stringify(details)],
        );
        openRunId = null;
        openStartedAt = null;
      }
    }
  }

  // No `recipe`/`quality_score` key — no recipe data model or quality
  // formula exists anywhere yet (see main-api-requirements.md); inventing
  // either would bake a fake fact into a real table. Only genuinely
  // measurable fields, at (or nearest-before, within a few seconds of)
  // the batch boundary.
  private async buildDetails(deviceId: string, startTime: string, endTime: string) {
    const [startVals, endVals] = await Promise.all([
      this.nearestValues(deviceId, startTime),
      this.nearestValues(deviceId, endTime),
    ]);
    const moistureLoss =
      startVals.current_moisture_pct != null && endVals.current_moisture_pct != null
        ? Math.round((startVals.current_moisture_pct - endVals.current_moisture_pct) * 10) / 10
        : null;
    return {
      initial_moisture_pct: startVals.current_moisture_pct ?? null,
      final_moisture_pct: endVals.current_moisture_pct ?? null,
      moisture_loss_pct: moistureLoss,
      loadcell_start_g: {
        loadcell_1: startVals.loadcell_1 ?? null,
        loadcell_2: startVals.loadcell_2 ?? null,
        loadcell_3: startVals.loadcell_3 ?? null,
      },
      loadcell_end_g: {
        loadcell_1: endVals.loadcell_1 ?? null,
        loadcell_2: endVals.loadcell_2 ?? null,
        loadcell_3: endVals.loadcell_3 ?? null,
      },
      duration_seconds: Math.round((new Date(endTime).getTime() - new Date(startTime).getTime()) / 1000),
    };
  }

  private async nearestValues(deviceId: string, atTime: string): Promise<Record<string, number | null>> {
    const r = await this.timescalePool.query(
      `SELECT DISTINCT ON (metric_id) metric_id, value
       FROM telemetry
       WHERE device_id = $1 AND metric_id = ANY($2::text[]) AND time <= $3
       ORDER BY metric_id, time DESC`,
      [deviceId, CYCLE_METRIC_IDS, atTime],
    );
    const out: Record<string, number | null> = {};
    for (const row of r.rows) out[row.metric_id] = row.value;
    return out;
  }
}
