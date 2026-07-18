import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';

import { PLATFORM_DB_POOL, TIMESCALE_DB_POOL } from '../src/database/database.constants';
import { DatabaseModule } from '../src/database/database.module';
import { HealthModule } from '../src/health/health.module';
import { FakePool, pgError } from './fakePool';

// Establishes the pattern every future module's tests follow: a fresh
// TestingModule per test, fake pool doubles injected via the same DI tokens
// production code uses (no real DB, no real HTTP server), HTTP assertions via
// supertest against app.getHttpServer() — the Nest analog to Fastify's
// .inject() used in internal-portal/backend's tests.
//
// DatabaseModule is imported (not just HealthModule) because its providers
// are what's being overridden — @Global() makes its exports visible to
// HealthModule without HealthModule importing it directly, same as the real
// app. overrideProvider replaces the provider definition before the module
// graph is instantiated, so DatabaseModule's real factories (which need
// APP_CONFIG) never actually run.
async function buildApp(platformPool: FakePool, timescalePool: FakePool): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [DatabaseModule, HealthModule] })
    .overrideProvider(PLATFORM_DB_POOL)
    .useValue(platformPool)
    .overrideProvider(TIMESCALE_DB_POOL)
    .useValue(timescalePool)
    .compile();

  const app = moduleRef.createNestApplication();
  await app.init();
  return app;
}

describe('GET /health', () => {
  let app: INestApplication | undefined;

  afterEach(async () => {
    await app?.close();
  });

  it('returns ok when both pools respond', async () => {
    app = await buildApp(new FakePool([[{ '?column?': 1 }]]), new FakePool([[{ '?column?': 1 }]]));
    const res = await request(app.getHttpServer()).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.platformDb).toBe('fulfilled');
    expect(res.body.timescaleDb).toBe('fulfilled');
  });

  it('returns 503 when the timescale pool fails', async () => {
    app = await buildApp(new FakePool([[{ '?column?': 1 }]]), new FakePool([], [pgError('ECONNREFUSED')]));
    const res = await request(app.getHttpServer()).get('/health');
    expect(res.status).toBe(503);
    expect(res.body.status).toBe('degraded');
    expect(res.body.timescaleDb).toBe('rejected');
  });
});
