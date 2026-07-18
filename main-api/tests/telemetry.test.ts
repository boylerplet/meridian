import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';

import { TIMESCALE_DB_POOL } from '../src/database/database.constants';
import { TelemetryController } from '../src/telemetry/telemetry.controller';
import { TelemetryService } from '../src/telemetry/telemetry.service';
import { FakePool } from './fakePool';

async function buildApp(pool: FakePool): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({
    controllers: [TelemetryController],
    providers: [TelemetryService, { provide: TIMESCALE_DB_POOL, useValue: pool }],
  }).compile();
  const app = moduleRef.createNestApplication();
  await app.init();
  return app;
}

describe('TelemetryController', () => {
  let app: INestApplication | undefined;
  afterEach(async () => {
    await app?.close();
  });

  it('GET current uses DISTINCT ON per metric_id', async () => {
    const pool = new FakePool([[{ metric_id: 'zone1_temp', value: 1234.5, flagged: false, time: '2026-07-15T10:00:00Z' }]]);
    app = await buildApp(pool);
    const res = await request(app.getHttpServer()).get('/devices/d1/telemetry/current');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([{ metricId: 'zone1_temp', value: 1234.5, flagged: false, time: '2026-07-15T10:00:00Z' }]);
    expect(pool.calls[0].text).toMatch(/DISTINCT ON \(metric_id\)/);
    expect(pool.calls[0].values).toEqual(['d1']);
  });

  it('GET series raw does not use time_bucket', async () => {
    const pool = new FakePool([[{ time: '2026-07-15T10:00:00Z', value: 900 }]]);
    app = await buildApp(pool);
    const res = await request(app.getHttpServer())
      .get('/devices/d1/telemetry/series')
      .query({ metric: 'zone1_temp', from: '2026-07-15T00:00:00Z', to: '2026-07-15T23:59:59Z', resolution: 'raw' });
    expect(res.status).toBe(200);
    expect(pool.calls[0].text).not.toMatch(/time_bucket/);
    expect(pool.calls[0].values).toEqual(['d1', 'zone1_temp', '2026-07-15T00:00:00Z', '2026-07-15T23:59:59Z']);
  });

  it('GET series hourly uses time_bucket with the right interval', async () => {
    const pool = new FakePool([[{ bucket: '2026-07-15T10:00:00Z', value: '905.25' }]]);
    app = await buildApp(pool);
    const res = await request(app.getHttpServer())
      .get('/devices/d1/telemetry/series')
      .query({ metric: 'zone1_temp', from: '2026-07-15T00:00:00Z', to: '2026-07-15T23:59:59Z', resolution: 'hourly' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual([{ time: '2026-07-15T10:00:00Z', value: 905.25 }]);
    expect(pool.calls[0].text).toMatch(/time_bucket\(\$5::interval, time\)/);
    expect(pool.calls[0].values).toEqual(['d1', 'zone1_temp', '2026-07-15T00:00:00Z', '2026-07-15T23:59:59Z', '1 hour']);
  });

  it('GET series 400s on a missing required query param', async () => {
    app = await buildApp(new FakePool());
    const res = await request(app.getHttpServer()).get('/devices/d1/telemetry/series').query({ metric: 'zone1_temp' });
    expect(res.status).toBe(400);
  });
});
