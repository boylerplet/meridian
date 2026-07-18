import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Pool } from 'pg';

import { PLATFORM_DB_POOL } from '../database/database.constants';
import type { AlarmListQueryDto } from './alarms.dto';

export interface AlarmRow {
  id: string;
  tenant_id: string;
  device_id: string;
  alarm_rule_id: string;
  severity: 'info' | 'warning' | 'critical';
  status: 'open' | 'acknowledged' | 'resolved';
  message: string;
  triggered_at: string;
  acknowledged_at: string | null;
  acknowledged_by: string | null;
  resolved_at: string | null;
  resolved_by: string | null;
  metric_snapshot: Record<string, unknown>;
}

@Injectable()
export class AlarmsService {
  constructor(@Inject(PLATFORM_DB_POOL) private readonly pool: Pool) {}

  async listRules() {
    const r = await this.pool.query(
      `SELECT * FROM alarm_rules WHERE deactivated_at IS NULL ORDER BY machine_type_id, metric_id`,
    );
    return r.rows;
  }

  async getRule(id: string) {
    const r = await this.pool.query(`SELECT * FROM alarm_rules WHERE id = $1 AND deactivated_at IS NULL`, [id]);
    return r.rows[0] ?? null;
  }

  async listForSite(siteId: string, filters: AlarmListQueryDto): Promise<AlarmRow[]> {
    const conditions = ['d.site_id = $1'];
    const values: unknown[] = [siteId];
    if (filters.severity) {
      values.push(filters.severity);
      conditions.push(`a.severity = $${values.length}`);
    }
    if (filters.status) {
      values.push(filters.status);
      conditions.push(`a.status = $${values.length}`);
    }
    if (filters.deviceId) {
      values.push(filters.deviceId);
      conditions.push(`a.device_id = $${values.length}`);
    }
    if (filters.machineType) {
      values.push(filters.machineType);
      conditions.push(`mt.key = $${values.length}`);
    }
    if (filters.from) {
      values.push(filters.from);
      conditions.push(`a.triggered_at >= $${values.length}`);
    }
    if (filters.to) {
      values.push(filters.to);
      conditions.push(`a.triggered_at <= $${values.length}`);
    }
    const r = await this.pool.query(
      `SELECT a.* FROM alarms a
       JOIN devices d ON d.id = a.device_id
       JOIN machine_types mt ON mt.id = d.machine_type_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY a.triggered_at DESC`,
      values,
    );
    return r.rows;
  }

  async listForDevice(deviceId: string): Promise<AlarmRow[]> {
    const r = await this.pool.query(`SELECT * FROM alarms WHERE device_id = $1 ORDER BY triggered_at DESC`, [
      deviceId,
    ]);
    return r.rows;
  }

  async getOne(id: string): Promise<AlarmRow | null> {
    const r = await this.pool.query(`SELECT * FROM alarms WHERE id = $1`, [id]);
    return r.rows[0] ?? null;
  }

  async acknowledge(id: string, userId: string): Promise<AlarmRow> {
    const existing = await this.getOne(id);
    if (!existing) throw new NotFoundException();
    if (existing.status !== 'open') {
      throw new BadRequestException(`alarm is ${existing.status}, cannot acknowledge`);
    }
    const r = await this.pool.query(
      `UPDATE alarms SET status = 'acknowledged', acknowledged_at = now(), acknowledged_by = $2
       WHERE id = $1 RETURNING *`,
      [id, userId],
    );
    return r.rows[0];
  }

  async resolveAlarm(id: string, userId: string): Promise<AlarmRow> {
    const existing = await this.getOne(id);
    if (!existing) throw new NotFoundException();
    if (existing.status === 'resolved') {
      throw new BadRequestException('alarm is already resolved');
    }
    const r = await this.pool.query(
      `UPDATE alarms SET status = 'resolved', resolved_at = now(), resolved_by = $2
       WHERE id = $1 RETURNING *`,
      [id, userId],
    );
    return r.rows[0];
  }
}
