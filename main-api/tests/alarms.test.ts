import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';

import type { AuthenticatedUser } from '../src/auth/types';
import { AlarmsController } from '../src/alarms/alarms.controller';
import { AlarmsService } from '../src/alarms/alarms.service';
import { PLATFORM_DB_POOL } from '../src/database/database.constants';
import { FakePool } from './fakePool';

const SITE_MANAGER: AuthenticatedUser = {
  userId: 'u1',
  tenantId: 't1',
  role: 'site_manager',
  email: 'a@b.com',
  displayName: 'A',
  grants: [{ tenantScopeId: null, regionScopeId: null, siteScopeId: 's1' }],
};

async function buildApp(pool: FakePool): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({
    controllers: [AlarmsController],
    providers: [AlarmsService, { provide: PLATFORM_DB_POOL, useValue: pool }],
  }).compile();
  const app = moduleRef.createNestApplication();
  app.use((req: { user?: AuthenticatedUser }, _res: unknown, next: () => void) => {
    req.user = SITE_MANAGER;
    next();
  });
  await app.init();
  return app;
}

describe('AlarmsController', () => {
  let app: INestApplication | undefined;
  afterEach(async () => {
    await app?.close();
  });

  it('GET /sites/:id/alarms applies severity/status/machineType filters via the mt join', async () => {
    const pool = new FakePool([[]]);
    app = await buildApp(pool);
    const res = await request(app.getHttpServer())
      .get('/sites/s1/alarms')
      .query({ severity: 'critical', status: 'open', machineType: 'tea_withering' });
    expect(res.status).toBe(200);
    expect(pool.calls[0].text).toMatch(/a\.severity = \$2/);
    expect(pool.calls[0].text).toMatch(/a\.status = \$3/);
    expect(pool.calls[0].text).toMatch(/mt\.key = \$4/);
    expect(pool.calls[0].values).toEqual(['s1', 'critical', 'open', 'tea_withering']);
  });

  it('PATCH /alarms/:id/acknowledge succeeds on an open alarm', async () => {
    const pool = new FakePool([
      [{ id: 'a1', status: 'open' }], // getOne (existence + status check)
      [{ id: 'a1', status: 'acknowledged', acknowledged_by: 'u1' }], // UPDATE ... RETURNING
    ]);
    app = await buildApp(pool);
    const res = await request(app.getHttpServer()).patch('/alarms/a1/acknowledge');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('acknowledged');
    expect(pool.calls[1].values).toEqual(['a1', 'u1']);
  });

  it('PATCH /alarms/:id/acknowledge 400s an already-acknowledged alarm', async () => {
    const pool = new FakePool([[{ id: 'a1', status: 'acknowledged' }]]);
    app = await buildApp(pool);
    const res = await request(app.getHttpServer()).patch('/alarms/a1/acknowledge');
    expect(res.status).toBe(400);
  });

  it('PATCH /alarms/:id/resolve 404s a missing alarm', async () => {
    const pool = new FakePool([[]]);
    app = await buildApp(pool);
    const res = await request(app.getHttpServer()).patch('/alarms/missing/resolve');
    expect(res.status).toBe(404);
  });

  it('PATCH /alarms/:id/resolve succeeds from acknowledged', async () => {
    const pool = new FakePool([
      [{ id: 'a1', status: 'acknowledged' }],
      [{ id: 'a1', status: 'resolved', resolved_by: 'u1' }],
    ]);
    app = await buildApp(pool);
    const res = await request(app.getHttpServer()).patch('/alarms/a1/resolve');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('resolved');
  });
});
