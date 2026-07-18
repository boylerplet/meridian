import { Inject, Injectable } from '@nestjs/common';
import type { Pool } from 'pg';

import { PLATFORM_DB_POOL } from '../database/database.constants';
import type { ListQueryDto } from './process-runs.dto';

export interface ProcessRunRow {
  id: string;
  tenant_id: string;
  device_id: string;
  machine_type_id: string;
  status: 'in_progress' | 'completed';
  started_at: string;
  ended_at: string | null;
  operator: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

@Injectable()
export class ProcessRunsService {
  constructor(@Inject(PLATFORM_DB_POOL) private readonly pool: Pool) {}

  async listForSite(siteId: string, filters: ListQueryDto): Promise<ProcessRunRow[]> {
    const conditions = ['d.site_id = $1'];
    const values: unknown[] = [siteId];
    if (filters.status) {
      values.push(filters.status);
      conditions.push(`pr.status = $${values.length}`);
    }
    if (filters.deviceId) {
      values.push(filters.deviceId);
      conditions.push(`pr.device_id = $${values.length}`);
    }
    if (filters.from) {
      values.push(filters.from);
      conditions.push(`pr.started_at >= $${values.length}`);
    }
    if (filters.to) {
      values.push(filters.to);
      conditions.push(`pr.started_at <= $${values.length}`);
    }
    const r = await this.pool.query(
      `SELECT pr.* FROM process_runs pr JOIN devices d ON d.id = pr.device_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY pr.started_at DESC`,
      values,
    );
    return r.rows;
  }

  async listForDevice(deviceId: string): Promise<ProcessRunRow[]> {
    const r = await this.pool.query(`SELECT * FROM process_runs WHERE device_id = $1 ORDER BY started_at DESC`, [
      deviceId,
    ]);
    return r.rows;
  }

  async getOne(id: string): Promise<ProcessRunRow | null> {
    const r = await this.pool.query(`SELECT * FROM process_runs WHERE id = $1`, [id]);
    return r.rows[0] ?? null;
  }

  async getMany(ids: string[]): Promise<ProcessRunRow[]> {
    const r = await this.pool.query(`SELECT * FROM process_runs WHERE id = ANY($1::uuid[])`, [ids]);
    return r.rows;
  }

  async annotate(id: string, operator: string): Promise<ProcessRunRow | null> {
    const r = await this.pool.query(`UPDATE process_runs SET operator = $2 WHERE id = $1 RETURNING *`, [
      id,
      operator,
    ]);
    return r.rows[0] ?? null;
  }
}
