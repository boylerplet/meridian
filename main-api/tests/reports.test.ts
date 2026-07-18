import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';

import type { AuthenticatedUser, ResourceScopeChain } from '../src/auth/types';
import { ResourceScopeService } from '../src/common/resource-scope.service';
import { PLATFORM_DB_POOL, TIMESCALE_DB_POOL } from '../src/database/database.constants';
import { toCsv } from '../src/reports/csv';
import { ReportsController } from '../src/reports/reports.controller';
import { ReportsService } from '../src/reports/reports.service';
import { TelemetryService } from '../src/telemetry/telemetry.service';
import { FakePool } from './fakePool';

describe('toCsv', () => {
  it('quotes values containing commas, quotes, or newlines', () => {
    expect(toCsv(['a', 'b'], [['x,y', 'z']])).toBe('a,b\n"x,y",z');
    expect(toCsv(['a'], [['he said "hi"']])).toBe('a\n"he said ""hi"""');
    expect(toCsv(['a'], [[null]])).toBe('a\n');
  });
});

describe('ReportsService.exportDeviceDay', () => {
  it('builds a raw CSV and writes one audit_log row', async () => {
    const timescalePool = new FakePool([
      [
        { time: '2026-07-15T00:01:00Z', metric_id: 'zone1_temp', value: 1200, flagged: false },
        { time: '2026-07-15T00:01:00Z', metric_id: 'zone2_temp', value: 1210, flagged: true },
      ],
    ]);
    const platformPool = new FakePool([[]]); // audit_log INSERT
    const moduleRef = await Test.createTestingModule({
      providers: [
        ReportsService,
        TelemetryService,
        { provide: PLATFORM_DB_POOL, useValue: platformPool },
        { provide: TIMESCALE_DB_POOL, useValue: timescalePool },
      ],
    }).compile();
    const service = moduleRef.get(ReportsService);

    const csv = await service.exportDeviceDay('d1', '2026-07-15', 'u1', 't1');
    expect(csv).toBe(
      'time,metric_id,value,flagged\n' +
        '2026-07-15T00:01:00Z,zone1_temp,1200,false\n' +
        '2026-07-15T00:01:00Z,zone2_temp,1210,true',
    );
    expect(platformPool.calls[0].text).toMatch(/INSERT INTO audit_log/);
    expect(platformPool.calls[0].values).toEqual(['t1', 'u1', 'export_telemetry_csv', 'device', 'd1', 2, JSON.stringify({ date: '2026-07-15' })]);
  });
});

const SITE_MANAGER: AuthenticatedUser = {
  userId: 'u1',
  tenantId: 't1',
  role: 'site_manager',
  email: 'a@b.com',
  displayName: 'A',
  grants: [{ tenantScopeId: null, regionScopeId: null, siteScopeId: 's1' }],
};

async function buildApp(
  platformPool: FakePool,
  timescalePool: FakePool,
  resourceScope?: ResourceScopeChain,
): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({
    controllers: [ReportsController],
    providers: [
      ReportsService,
      TelemetryService,
      ResourceScopeService,
      { provide: PLATFORM_DB_POOL, useValue: platformPool },
      { provide: TIMESCALE_DB_POOL, useValue: timescalePool },
    ],
  }).compile();
  const app = moduleRef.createNestApplication();
  app.use((req: { user?: AuthenticatedUser; resourceScope?: ResourceScopeChain }, _res: unknown, next: () => void) => {
    req.user = SITE_MANAGER;
    if (resourceScope) req.resourceScope = resourceScope;
    next();
  });
  await app.init();
  return app;
}

describe('ReportsController', () => {
  let app: INestApplication | undefined;
  afterEach(async () => {
    await app?.close();
  });

  it('GET /reports/telemetry-export sets CSV headers and 403s outside grant', async () => {
    const platformPool = new FakePool([[{ tenant_id: 't1', region_id: null, site_id: 's-other' }]]);
    app = await buildApp(platformPool, new FakePool());
    const res = await request(app.getHttpServer())
      .get('/reports/telemetry-export')
      .query({ deviceId: '11111111-1111-1111-1111-111111111111', date: '2026-07-15' });
    expect(res.status).toBe(403);
  });

  it('GET /reports/telemetry-export succeeds and sets Content-Disposition', async () => {
    const platformPool = new FakePool([
      [{ tenant_id: 't1', region_id: null, site_id: 's1' }], // resourceScope.resolve
      [], // audit_log insert
    ]);
    const timescalePool = new FakePool([[{ time: '2026-07-15T00:00:00Z', metric_id: 'x', value: 1, flagged: false }]]);
    app = await buildApp(platformPool, timescalePool);
    const res = await request(app.getHttpServer())
      .get('/reports/telemetry-export')
      .query({ deviceId: '11111111-1111-1111-1111-111111111111', date: '2026-07-15' });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/csv/);
    expect(res.headers['content-disposition']).toContain('2026-07-15.csv');
  });

  it('GET /sites/:id/telemetry-export uses the pre-resolved resourceScope, not a fresh lookup', async () => {
    const platformPool = new FakePool([
      [{ id: 'd1' }], // devices at site
      [], // audit_log insert
    ]);
    const timescalePool = new FakePool([[]]);
    app = await buildApp(platformPool, timescalePool, { tenantId: 't1', regionId: null, siteId: 's1' });
    const res = await request(app.getHttpServer())
      .get('/sites/s1/telemetry-export')
      .query({ from: '2026-07-15T00:00:00Z', to: '2026-07-15T23:59:59Z' });
    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toContain('s1-export.csv');
  });
});
