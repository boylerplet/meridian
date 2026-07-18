import { Controller, Get, Inject, NotFoundException, Param } from '@nestjs/common';
import type { Pool } from 'pg';

import { ScopedBy } from '../common/scoped-by.decorator';
import { PLATFORM_DB_POOL } from '../database/database.constants';

@Controller('regions')
export class RegionsController {
  constructor(@Inject(PLATFORM_DB_POOL) private readonly pool: Pool) {}

  @ScopedBy('region')
  @Get(':id')
  async getOne(@Param('id') id: string) {
    const r = await this.pool.query(
      `SELECT id, tenant_id, name, created_at FROM regions WHERE id = $1 AND deactivated_at IS NULL`,
      [id],
    );
    if (!r.rows[0]) throw new NotFoundException();
    return r.rows[0];
  }

  @ScopedBy('region')
  @Get(':id/sites')
  async sites(@Param('id') id: string) {
    const r = await this.pool.query(
      `SELECT id, tenant_id, region_id, name, created_at FROM sites WHERE region_id = $1 AND deactivated_at IS NULL ORDER BY name`,
      [id],
    );
    return r.rows;
  }
}
