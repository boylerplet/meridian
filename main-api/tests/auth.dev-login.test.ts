import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';

import { AUTH_TOKEN_VERIFIER } from '../src/auth/auth.constants';
import { AuthController } from '../src/auth/auth.controller';
import { StubTokenVerifier } from '../src/auth/stub-token-verifier';
import { APP_CONFIG } from '../src/config/config.constants';
import type { AppConfig } from '../src/config/env.schema';
import { PLATFORM_DB_POOL } from '../src/database/database.constants';
import { FakePool } from './fakePool';

function baseConfig(enableDevLogin: boolean): AppConfig {
  return {
    NODE_ENV: 'test',
    PORT: 4100,
    PLATFORM_DB_HOST: 'x',
    PLATFORM_DB_PORT: 5432,
    PLATFORM_DB_NAME: 'x',
    PLATFORM_DB_USER: 'x',
    PLATFORM_DB_PASSWORD: 'x',
  PLATFORM_DB_POOL_MAX: 10,
    TIMESCALE_DB_HOST: 'x',
    TIMESCALE_DB_PORT: 5432,
    TIMESCALE_DB_NAME: 'x',
    TIMESCALE_DB_USER: 'x',
    TIMESCALE_DB_PASSWORD: 'x',
  TIMESCALE_DB_POOL_MAX: 10,
    AUTH_JWT_SECRET: 'test-secret',
    ENABLE_DEV_LOGIN: enableDevLogin,
    BATCH_DETECTOR_INITIAL_LOOKBACK_HOURS: 24,
  };
}

async function buildApp(config: AppConfig, pool: FakePool): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({
    controllers: [AuthController],
    providers: [
      { provide: APP_CONFIG, useValue: config },
      { provide: PLATFORM_DB_POOL, useValue: pool },
      StubTokenVerifier,
      { provide: AUTH_TOKEN_VERIFIER, useExisting: StubTokenVerifier },
    ],
  }).compile();
  const app = moduleRef.createNestApplication();
  await app.init();
  return app;
}

describe('POST /auth/dev-login', () => {
  let app: INestApplication | undefined;
  afterEach(async () => {
    await app?.close();
  });

  it('404s when ENABLE_DEV_LOGIN is false', async () => {
    app = await buildApp(baseConfig(false), new FakePool());
    const res = await request(app.getHttpServer())
      .post('/auth/dev-login')
      .send({ email: 'a@b.com', role: 'org_admin', tenantSlug: 'assam-tea-estates' });
    expect(res.status).toBe(404);
  });

  it('400s when tenantSlug is missing for a non-platform_admin role', async () => {
    app = await buildApp(baseConfig(true), new FakePool());
    const res = await request(app.getHttpServer()).post('/auth/dev-login').send({ email: 'a@b.com', role: 'org_admin' });
    expect(res.status).toBe(400);
  });

  it('404s an unknown tenantSlug', async () => {
    app = await buildApp(baseConfig(true), new FakePool([[]]));
    const res = await request(app.getHttpServer())
      .post('/auth/dev-login')
      .send({ email: 'a@b.com', role: 'org_admin', tenantSlug: 'nope' });
    expect(res.status).toBe(404);
  });

  it('mints a token and writes user + tenant-scope grant for org_admin', async () => {
    const pool = new FakePool([
      [{ id: 't1' }], // tenant lookup
      [{ id: 'u1' }], // user upsert
      [], // grant delete
      [], // grant insert
    ]);
    app = await buildApp(baseConfig(true), pool);
    const res = await request(app.getHttpServer())
      .post('/auth/dev-login')
      .send({ email: 'a@b.com', role: 'org_admin', tenantSlug: 'assam-tea-estates' });
    expect(res.status).toBe(201);
    expect(typeof res.body.token).toBe('string');
    expect(pool.calls[3].text).toMatch(/INSERT INTO user_grants/);
    expect(pool.calls[3].text).toMatch(/tenant_scope_id/);
    expect(pool.calls[3].values).toEqual(['u1', 't1']);
  });

  it('mints a token with no grant row for platform_admin', async () => {
    const pool = new FakePool([
      [{ id: 'u1' }], // user upsert (no tenant lookup since no tenantSlug)
      [], // grant delete
    ]);
    app = await buildApp(baseConfig(true), pool);
    const res = await request(app.getHttpServer())
      .post('/auth/dev-login')
      .send({ email: 'admin@glance.io', role: 'platform_admin' });
    expect(res.status).toBe(201);
    expect(pool.calls).toHaveLength(2); // upsert + grant-delete only, no grant-insert
  });
});
