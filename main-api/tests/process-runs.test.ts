import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';

import { CurrentUser } from '../src/auth/current-user.decorator';
import type { AuthenticatedUser } from '../src/auth/types';
import { ResourceScopeService } from '../src/common/resource-scope.service';
import { PLATFORM_DB_POOL, TIMESCALE_DB_POOL } from '../src/database/database.constants';
import { ProcessRunsController } from '../src/process-runs/process-runs.controller';
import { ProcessRunsService } from '../src/process-runs/process-runs.service';
import { TelemetryService } from '../src/telemetry/telemetry.service';
import { FakePool } from './fakePool';

// CurrentUser reads req.user, normally populated by JwtAuthGuard — these
// tests exercise the controller directly (guards proven separately in
// tenancy.test.ts), so a tiny middleware stands in for that population step.
const SITE_MANAGER: AuthenticatedUser = {
  userId: 'u1',
  tenantId: 't1',
  role: 'site_manager',
  email: 'a@b.com',
  displayName: 'A',
  grants: [{ tenantScopeId: null, regionScopeId: null, siteScopeId: 's1' }],
};

async function buildApp(platformPool: FakePool, timescalePool: FakePool): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({
    controllers: [ProcessRunsController],
    providers: [
      ProcessRunsService,
      TelemetryService,
      ResourceScopeService,
      { provide: PLATFORM_DB_POOL, useValue: platformPool },
      { provide: TIMESCALE_DB_POOL, useValue: timescalePool },
    ],
  }).compile();
  const app = moduleRef.createNestApplication();
  app.use((req: { user?: AuthenticatedUser }, _res: unknown, next: () => void) => {
    req.user = SITE_MANAGER;
    next();
  });
  await app.init();
  return app;
}

describe('ProcessRunsController', () => {
  let app: INestApplication | undefined;
  afterEach(async () => {
    await app?.close();
  });

  it('GET /sites/:id/process-runs applies status/device/date filters', async () => {
    const pool = new FakePool([[]]);
    app = await buildApp(pool, new FakePool());
    const res = await request(app.getHttpServer())
      .get('/sites/s1/process-runs')
      .query({ status: 'completed', deviceId: '11111111-1111-1111-1111-111111111111' });
    expect(res.status).toBe(200);
    expect(pool.calls[0].text).toMatch(/pr\.status = \$2/);
    expect(pool.calls[0].text).toMatch(/pr\.device_id = \$3/);
    expect(pool.calls[0].values).toEqual(['s1', 'completed', '11111111-1111-1111-1111-111111111111']);
  });

  it('GET /process-runs/:id 404s when missing', async () => {
    const pool = new FakePool([[]]);
    app = await buildApp(pool, new FakePool());
    const res = await request(app.getHttpServer()).get('/process-runs/missing');
    expect(res.status).toBe(404);
  });

  it('PATCH /process-runs/:id annotates the operator', async () => {
    const pool = new FakePool([[{ id: 'r1', operator: 'Rahul Deka' }]]);
    app = await buildApp(pool, new FakePool());
    const res = await request(app.getHttpServer()).patch('/process-runs/r1').send({ operator: 'Rahul Deka' });
    expect(res.status).toBe(200);
    expect(res.body.operator).toBe('Rahul Deka');
    expect(pool.calls[0].values).toEqual(['r1', 'Rahul Deka']);
  });

  it('GET /process-runs/compare 400s when run machine types differ', async () => {
    const pool = new FakePool([
      [
        { id: 'r1', device_id: 'd1', machine_type_id: 'mt-tea', started_at: '2026-07-15T05:00:00Z', ended_at: null },
        { id: 'r2', device_id: 'd2', machine_type_id: 'mt-blast', started_at: '2026-07-15T05:00:00Z', ended_at: null },
      ],
    ]);
    app = await buildApp(pool, new FakePool());
    const res = await request(app.getHttpServer())
      .get('/process-runs/compare')
      .query({ ids: 'r1,r2', metric: 'current_moisture_pct' });
    expect(res.status).toBe(400);
  });

  it('GET /process-runs/compare 403s a run outside the caller\'s grant', async () => {
    const runId1 = '11111111-1111-1111-1111-111111111111';
    const runId2 = '22222222-2222-2222-2222-222222222222';
    const platformPool = new FakePool([
      [
        { id: runId1, device_id: 'd1', machine_type_id: 'mt-tea', started_at: '2026-07-15T05:00:00Z', ended_at: null },
        { id: runId2, device_id: 'd2', machine_type_id: 'mt-tea', started_at: '2026-07-15T05:00:00Z', ended_at: null },
      ],
      [{ tenant_id: 't1', region_id: null, site_id: 's-other' }], // d1 belongs to a site the caller isn't granted
    ]);
    app = await buildApp(platformPool, new FakePool());
    const res = await request(app.getHttpServer())
      .get('/process-runs/compare')
      .query({ ids: `${runId1},${runId2}`, metric: 'current_moisture_pct' });
    expect(res.status).toBe(403);
  });

  it('GET /process-runs/compare returns batch-relative elapsed series for runs within grant', async () => {
    const runId1 = '11111111-1111-1111-1111-111111111111';
    const runId2 = '22222222-2222-2222-2222-222222222222';
    const platformPool = new FakePool([
      [
        { id: runId1, device_id: 'd1', machine_type_id: 'mt-tea', started_at: '2026-07-15T05:00:00Z', ended_at: '2026-07-15T08:00:00Z' },
        { id: runId2, device_id: 'd2', machine_type_id: 'mt-tea', started_at: '2026-07-14T05:00:00Z', ended_at: '2026-07-14T08:00:00Z' },
      ],
      [{ tenant_id: 't1', region_id: null, site_id: 's1' }],
      [{ tenant_id: 't1', region_id: null, site_id: 's1' }],
    ]);
    const timescalePool = new FakePool([
      [{ time: '2026-07-15T05:30:00Z', value: 70 }],
      [{ time: '2026-07-14T05:15:00Z', value: 72 }],
    ]);
    app = await buildApp(platformPool, timescalePool);
    const res = await request(app.getHttpServer())
      .get('/process-runs/compare')
      .query({ ids: `${runId1},${runId2}`, metric: 'current_moisture_pct' });
    expect(res.status).toBe(200);
    expect(res.body[0].points).toEqual([{ elapsedSeconds: 1800, value: 70 }]);
    expect(res.body[1].points).toEqual([{ elapsedSeconds: 900, value: 72 }]);
  });
});
