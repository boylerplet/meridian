import { Controller, Get, Inject, Param } from '@nestjs/common';
import type { Pool } from 'pg';

import { PLATFORM_DB_POOL } from '../database/database.constants';

// Global reference data, not tenant-scoped (a Tea Withering machine has the
// same metrics regardless of which client owns it — postgres/schema.sql's
// own comment on machine_types) — no @ScopedBy, any authenticated user can
// read it.
@Controller('machine-types')
export class MachineTypesController {
  constructor(@Inject(PLATFORM_DB_POOL) private readonly pool: Pool) {}

  @Get()
  async list() {
    const r = await this.pool.query(`SELECT id, key, name FROM machine_types ORDER BY name`);
    return r.rows;
  }

  @Get(':id/metrics')
  async metrics(@Param('id') id: string) {
    const r = await this.pool.query(
      `SELECT metric_id, unit, min, max FROM machine_type_metrics WHERE machine_type_id = $1 ORDER BY metric_id`,
      [id],
    );
    return r.rows;
  }
}
