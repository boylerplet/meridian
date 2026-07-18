import { Controller, Get, Inject, NotFoundException, Param } from '@nestjs/common';
import type { Pool } from 'pg';

import { ScopedBy } from '../common/scoped-by.decorator';
import { PLATFORM_DB_POOL } from '../database/database.constants';

@Controller('sites')
export class SitesController {
  constructor(@Inject(PLATFORM_DB_POOL) private readonly pool: Pool) {}

  @ScopedBy('site')
  @Get(':id')
  async getOne(@Param('id') id: string) {
    const r = await this.pool.query(
      `SELECT id, tenant_id, region_id, name, created_at FROM sites WHERE id = $1 AND deactivated_at IS NULL`,
      [id],
    );
    if (!r.rows[0]) throw new NotFoundException();
    return r.rows[0];
  }

  // Known gap (see auth.controller.ts's dev-login comment): Operator grants
  // are site-scoped same as Site Manager — there's no device-level grant
  // column in postgres/schema.sql's user_grants — so an Operator hitting this
  // currently sees every device at their site, not just "their" assigned
  // device(s) per frontend-requirements.md. Not invented around here.
  @ScopedBy('site')
  @Get(':id/devices')
  async devices(@Param('id') id: string) {
    const r = await this.pool.query(
      `SELECT d.id, d.tenant_id, d.site_id, d.node_id, mt.key AS machine_type, d.name,
              d.interval_seconds, d.enabled, d.created_at
       FROM devices d JOIN machine_types mt ON mt.id = d.machine_type_id
       WHERE d.site_id = $1 AND d.deactivated_at IS NULL
       ORDER BY d.name`,
      [id],
    );
    return r.rows;
  }
}
