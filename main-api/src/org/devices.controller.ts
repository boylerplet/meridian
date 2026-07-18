import { Controller, Get, Inject, NotFoundException, Param } from '@nestjs/common';
import type { Pool } from 'pg';

import { ScopedBy } from '../common/scoped-by.decorator';
import { PLATFORM_DB_POOL } from '../database/database.constants';

@Controller('devices')
export class DevicesController {
  constructor(@Inject(PLATFORM_DB_POOL) private readonly pool: Pool) {}

  @ScopedBy('device')
  @Get(':id')
  async getOne(@Param('id') id: string) {
    const r = await this.pool.query(
      `SELECT d.id, d.tenant_id, d.site_id, d.node_id, mt.key AS machine_type, d.name,
              d.interval_seconds, d.enabled, d.created_at
       FROM devices d JOIN machine_types mt ON mt.id = d.machine_type_id
       WHERE d.id = $1 AND d.deactivated_at IS NULL`,
      [id],
    );
    if (!r.rows[0]) throw new NotFoundException();
    return r.rows[0];
  }
}
