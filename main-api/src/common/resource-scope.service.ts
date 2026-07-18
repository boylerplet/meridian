import { Inject, Injectable } from '@nestjs/common';
import type { Pool } from 'pg';

import { PLATFORM_DB_POOL } from '../database/database.constants';
import type { ScopeKind } from './scoped-by.decorator';
import type { ResourceScopeChain } from '../auth/types';

@Injectable()
export class ResourceScopeService {
  constructor(@Inject(PLATFORM_DB_POOL) private readonly pool: Pool) {}

  async resolve(kind: ScopeKind, id: string): Promise<ResourceScopeChain | null> {
    switch (kind) {
      case 'device': {
        const r = await this.pool.query(
          `SELECT d.tenant_id, s.region_id, d.site_id
           FROM devices d JOIN sites s ON s.id = d.site_id
           WHERE d.id = $1`,
          [id],
        );
        return r.rows[0] ? { tenantId: r.rows[0].tenant_id, regionId: r.rows[0].region_id, siteId: r.rows[0].site_id } : null;
      }
      case 'site': {
        const r = await this.pool.query(`SELECT tenant_id, region_id, id AS site_id FROM sites WHERE id = $1`, [id]);
        return r.rows[0] ? { tenantId: r.rows[0].tenant_id, regionId: r.rows[0].region_id, siteId: r.rows[0].site_id } : null;
      }
      case 'region': {
        const r = await this.pool.query(`SELECT tenant_id, id AS region_id FROM regions WHERE id = $1`, [id]);
        return r.rows[0] ? { tenantId: r.rows[0].tenant_id, regionId: r.rows[0].region_id, siteId: null } : null;
      }
      case 'tenant': {
        const r = await this.pool.query(`SELECT id AS tenant_id FROM tenants WHERE id = $1`, [id]);
        return r.rows[0] ? { tenantId: r.rows[0].tenant_id, regionId: null, siteId: null } : null;
      }
      case 'process_run': {
        const r = await this.pool.query(
          `SELECT d.tenant_id, s.region_id, d.site_id
           FROM process_runs pr JOIN devices d ON d.id = pr.device_id JOIN sites s ON s.id = d.site_id
           WHERE pr.id = $1`,
          [id],
        );
        return r.rows[0] ? { tenantId: r.rows[0].tenant_id, regionId: r.rows[0].region_id, siteId: r.rows[0].site_id } : null;
      }
      case 'alarm': {
        const r = await this.pool.query(
          `SELECT d.tenant_id, s.region_id, d.site_id
           FROM alarms a JOIN devices d ON d.id = a.device_id JOIN sites s ON s.id = d.site_id
           WHERE a.id = $1`,
          [id],
        );
        return r.rows[0] ? { tenantId: r.rows[0].tenant_id, regionId: r.rows[0].region_id, siteId: r.rows[0].site_id } : null;
      }
    }
  }
}
