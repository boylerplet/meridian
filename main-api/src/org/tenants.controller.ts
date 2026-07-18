import { Controller, Get, Inject, NotFoundException, Param } from '@nestjs/common';
import type { Pool } from 'pg';

import { Roles } from '../auth/roles.decorator';
import { ScopedBy } from '../common/scoped-by.decorator';
import { PLATFORM_DB_POOL } from '../database/database.constants';

@Controller('tenants')
export class TenantsController {
  constructor(@Inject(PLATFORM_DB_POOL) private readonly pool: Pool) {}

  @Roles('platform_admin')
  @Get()
  async list() {
    const r = await this.pool.query(
      `SELECT id, name, slug, created_at FROM tenants WHERE deactivated_at IS NULL ORDER BY name`,
    );
    return r.rows;
  }

  @ScopedBy('tenant')
  @Get(':id')
  async getOne(@Param('id') id: string) {
    const r = await this.pool.query(
      `SELECT id, name, slug, created_at FROM tenants WHERE id = $1 AND deactivated_at IS NULL`,
      [id],
    );
    if (!r.rows[0]) throw new NotFoundException();
    return r.rows[0];
  }

  @ScopedBy('tenant')
  @Get(':id/regions')
  async regions(@Param('id') id: string) {
    const r = await this.pool.query(
      `SELECT id, tenant_id, name, created_at FROM regions WHERE tenant_id = $1 AND deactivated_at IS NULL ORDER BY name`,
      [id],
    );
    return r.rows;
  }

  // Direct tenant->sites, for clients with no Region level shipped
  // (frontend-requirements.md: Region is optional per client).
  @ScopedBy('tenant')
  @Get(':id/sites')
  async sites(@Param('id') id: string) {
    const r = await this.pool.query(
      `SELECT id, tenant_id, region_id, name, created_at FROM sites WHERE tenant_id = $1 AND deactivated_at IS NULL ORDER BY name`,
      [id],
    );
    return r.rows;
  }
}
