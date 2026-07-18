import { Inject, Injectable } from '@nestjs/common';
import type { Pool } from 'pg';

import { TIMESCALE_DB_POOL } from '../database/database.constants';
import { RESOLUTION_INTERVALS, type SeriesQueryDto } from './series-query.dto';

export interface CurrentValueRow {
  metricId: string;
  value: number | null;
  flagged: boolean;
  time: string;
}

export interface SeriesPoint {
  time: string;
  value: number | null;
}

export interface RawTelemetryRow {
  time: string;
  metricId: string;
  value: number | null;
  flagged: boolean;
}

@Injectable()
export class TelemetryService {
  constructor(@Inject(TIMESCALE_DB_POOL) private readonly pool: Pool) {}

  /** Latest row per metric_id for a device — Postgres/Timescale's DISTINCT ON idiom. */
  async getCurrent(deviceId: string): Promise<CurrentValueRow[]> {
    const r = await this.pool.query(
      `SELECT DISTINCT ON (metric_id) metric_id, value, flagged, time
       FROM telemetry
       WHERE device_id = $1
       ORDER BY metric_id, time DESC`,
      [deviceId],
    );
    return r.rows.map((row) => ({ metricId: row.metric_id, value: row.value, flagged: row.flagged, time: row.time }));
  }

  async getSeries(deviceId: string, query: SeriesQueryDto): Promise<SeriesPoint[]> {
    if (query.resolution === 'raw') {
      const r = await this.pool.query(
        `SELECT time, value
         FROM telemetry
         WHERE device_id = $1 AND metric_id = $2 AND time >= $3 AND time <= $4
         ORDER BY time ASC`,
        [deviceId, query.metric, query.from, query.to],
      );
      return r.rows.map((row) => ({ time: row.time, value: row.value }));
    }

    const interval = RESOLUTION_INTERVALS[query.resolution];
    const r = await this.pool.query(
      `SELECT time_bucket($5::interval, time) AS bucket, avg(value) AS value
       FROM telemetry
       WHERE device_id = $1 AND metric_id = $2 AND time >= $3 AND time <= $4
       GROUP BY bucket
       ORDER BY bucket ASC`,
      [deviceId, query.metric, query.from, query.to, interval],
    );
    return r.rows.map((row) => ({ time: row.bucket, value: row.value === null ? null : Number(row.value) }));
  }

  /**
   * Raw, unaggregated rows for a device across a time range — used
   * internally by ReportsModule's CSV exports (device/day, site/range).
   * Deliberately not exposed as its own HTTP endpoint, to keep "who writes
   * audit_log for an export" to exactly one module.
   */
  async getRawRange(deviceId: string, from: string, to: string): Promise<RawTelemetryRow[]> {
    const r = await this.pool.query(
      `SELECT time, metric_id, value, flagged
       FROM telemetry
       WHERE device_id = $1 AND time >= $2 AND time <= $3
       ORDER BY time ASC`,
      [deviceId, from, to],
    );
    return r.rows.map((row) => ({ time: row.time, metricId: row.metric_id, value: row.value, flagged: row.flagged }));
  }
}
