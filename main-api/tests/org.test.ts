import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';

import { MachineTypesController } from '../src/org/machine-types.controller';
import { SitesController } from '../src/org/sites.controller';
import { TenantsController } from '../src/org/tenants.controller';
import { PLATFORM_DB_POOL } from '../src/database/database.constants';
import { FakePool } from './fakePool';

async function buildApp(controller: unknown, pool: FakePool): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({
    controllers: [controller as new (...args: unknown[]) => unknown],
    providers: [{ provide: PLATFORM_DB_POOL, useValue: pool }],
  }).compile();
  const app = moduleRef.createNestApplication();
  await app.init();
  return app;
}

describe('TenantsController', () => {
  let app: INestApplication | undefined;
  afterEach(async () => {
    await app?.close();
  });

  it('GET /tenants queries only active tenants', async () => {
    const pool = new FakePool([[{ id: 't1', name: 'Assam Tea', slug: 'assam-tea-estates', created_at: '2020-01-01' }]]);
    app = await buildApp(TenantsController, pool);
    const res = await request(app.getHttpServer()).get('/tenants');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(pool.calls[0].text).toMatch(/WHERE deactivated_at IS NULL/);
  });

  it('GET /tenants/:id 404s when not found', async () => {
    const pool = new FakePool([[]]);
    app = await buildApp(TenantsController, pool);
    const res = await request(app.getHttpServer()).get('/tenants/missing');
    expect(res.status).toBe(404);
  });

  it('GET /tenants/:id/sites scopes by tenant_id', async () => {
    const pool = new FakePool([[{ id: 's1', tenant_id: 't1', region_id: null, name: 'Guwahati Factory' }]]);
    app = await buildApp(TenantsController, pool);
    const res = await request(app.getHttpServer()).get('/tenants/t1/sites');
    expect(res.status).toBe(200);
    expect(pool.calls[0].values).toEqual(['t1']);
    expect(pool.calls[0].text).toMatch(/WHERE tenant_id = \$1/);
  });
});

describe('SitesController', () => {
  let app: INestApplication | undefined;
  afterEach(async () => {
    await app?.close();
  });

  it('GET /sites/:id/devices joins machine_types for the type key', async () => {
    const pool = new FakePool([
      [{ id: 'd1', tenant_id: 't1', site_id: 's1', node_id: 'tea-withering-001', machine_type: 'tea_withering', name: 'Tea Withering Unit 1' }],
    ]);
    app = await buildApp(SitesController, pool);
    const res = await request(app.getHttpServer()).get('/sites/s1/devices');
    expect(res.status).toBe(200);
    expect(res.body[0].machine_type).toBe('tea_withering');
    expect(pool.calls[0].text).toMatch(/JOIN machine_types mt ON mt\.id = d\.machine_type_id/);
    expect(pool.calls[0].text).toMatch(/WHERE d\.site_id = \$1/);
  });
});

describe('MachineTypesController', () => {
  let app: INestApplication | undefined;
  afterEach(async () => {
    await app?.close();
  });

  it('GET /machine-types/:id/metrics returns unit/min/max only', async () => {
    const pool = new FakePool([[{ metric_id: 'zone1_temp', unit: 'celsius', min: 800, max: 1600 }]]);
    app = await buildApp(MachineTypesController, pool);
    const res = await request(app.getHttpServer()).get('/machine-types/mt1/metrics');
    expect(res.status).toBe(200);
    expect(res.body[0]).toEqual({ metric_id: 'zone1_temp', unit: 'celsius', min: 800, max: 1600 });
  });
});
