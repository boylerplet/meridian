import { Controller, Get, INestApplication, Param } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';

import { AUTH_TOKEN_VERIFIER } from '../src/auth/auth.constants';
import { CurrentUser } from '../src/auth/current-user.decorator';
import { JwtAuthGuard } from '../src/auth/jwt-auth.guard';
import { Public } from '../src/auth/public.decorator';
import { StubTokenVerifier } from '../src/auth/stub-token-verifier';
import type { AuthenticatedUser } from '../src/auth/types';
import { ResourceScopeService } from '../src/common/resource-scope.service';
import { ScopedBy } from '../src/common/scoped-by.decorator';
import { TenancyGuard } from '../src/common/tenancy.guard';
import { APP_CONFIG } from '../src/config/config.constants';
import type { AppConfig } from '../src/config/env.schema';
import { PLATFORM_DB_POOL, TIMESCALE_DB_POOL } from '../src/database/database.constants';
import { FakePool } from './fakePool';

const SECRET = 'test-secret';
const FAKE_CONFIG: AppConfig = {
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
  AUTH_JWT_SECRET: SECRET,
  ENABLE_DEV_LOGIN: false,
  BATCH_DETECTOR_INITIAL_LOOKBACK_HOURS: 24,
};

// Throwaway controller exercising all three guard paths: @Public(),
// authenticated-but-unscoped, and @ScopedBy — real routes in later phases
// follow this exact same shape.
@Controller()
class TestController {
  @Public()
  @Get('public')
  publicRoute() {
    return { ok: true };
  }

  @Get('whoami')
  whoami(@CurrentUser() user: AuthenticatedUser) {
    return user;
  }

  @ScopedBy('device')
  @Get('devices/:id')
  device(@Param('id') id: string) {
    return { id };
  }
}

function sign(sub: string): string {
  return jwt.sign({ sub }, SECRET, { expiresIn: '1h' });
}

async function buildApp(platformPool: FakePool): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({
    controllers: [TestController],
    providers: [
      { provide: APP_CONFIG, useValue: FAKE_CONFIG },
      { provide: PLATFORM_DB_POOL, useValue: platformPool },
      { provide: TIMESCALE_DB_POOL, useValue: new FakePool() },
      StubTokenVerifier,
      { provide: AUTH_TOKEN_VERIFIER, useExisting: StubTokenVerifier },
      JwtAuthGuard,
      ResourceScopeService,
      TenancyGuard,
      { provide: APP_GUARD, useExisting: JwtAuthGuard },
      { provide: APP_GUARD, useExisting: TenancyGuard },
    ],
  }).compile();
  const app = moduleRef.createNestApplication();
  await app.init();
  return app;
}

describe('JwtAuthGuard + TenancyGuard', () => {
  let app: INestApplication | undefined;
  afterEach(async () => {
    await app?.close();
  });

  it('allows a @Public() route with no token', async () => {
    app = await buildApp(new FakePool());
    const res = await request(app.getHttpServer()).get('/public');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });

  it('401s a protected route with no token', async () => {
    app = await buildApp(new FakePool());
    const res = await request(app.getHttpServer()).get('/whoami');
    expect(res.status).toBe(401);
  });

  it('401s a token for a sub with no matching user', async () => {
    app = await buildApp(new FakePool([[]])); // users lookup: no rows
    const res = await request(app.getHttpServer()).get('/whoami').set('Authorization', `Bearer ${sign('dev:ghost@x.com')}`);
    expect(res.status).toBe(401);
  });

  it('resolves req.user for a valid token', async () => {
    const pool = new FakePool([
      [{ id: 'u1', tenant_id: 't1', email: 'a@b.com', display_name: 'A', role: 'org_admin' }],
      [{ tenant_scope_id: 't1', region_scope_id: null, site_scope_id: null }],
    ]);
    app = await buildApp(pool);
    const res = await request(app.getHttpServer()).get('/whoami').set('Authorization', `Bearer ${sign('dev:a@b.com')}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ userId: 'u1', tenantId: 't1', role: 'org_admin' });
    expect(res.body.grants).toEqual([{ tenantScopeId: 't1', regionScopeId: null, siteScopeId: null }]);
  });

  it('404s a @ScopedBy route for a nonexistent resource', async () => {
    const pool = new FakePool([
      [{ id: 'u1', tenant_id: 't1', email: 'a@b.com', display_name: 'A', role: 'site_manager' }],
      [{ tenant_scope_id: null, region_scope_id: null, site_scope_id: 's1' }],
      [], // device lookup: no rows
    ]);
    app = await buildApp(pool);
    const res = await request(app.getHttpServer())
      .get('/devices/missing')
      .set('Authorization', `Bearer ${sign('dev:a@b.com')}`);
    expect(res.status).toBe(404);
  });

  it('403s a resource in a different tenant', async () => {
    const pool = new FakePool([
      [{ id: 'u1', tenant_id: 't1', email: 'a@b.com', display_name: 'A', role: 'site_manager' }],
      [{ tenant_scope_id: null, region_scope_id: null, site_scope_id: 's1' }],
      [{ tenant_id: 't2', region_id: null, site_id: 's9' }], // device belongs to a different tenant
    ]);
    app = await buildApp(pool);
    const res = await request(app.getHttpServer())
      .get('/devices/d1')
      .set('Authorization', `Bearer ${sign('dev:a@b.com')}`);
    expect(res.status).toBe(403);
  });

  it('403s a same-tenant resource outside the caller\'s site grant', async () => {
    const pool = new FakePool([
      [{ id: 'u1', tenant_id: 't1', email: 'a@b.com', display_name: 'A', role: 'site_manager' }],
      [{ tenant_scope_id: null, region_scope_id: null, site_scope_id: 's1' }],
      [{ tenant_id: 't1', region_id: null, site_id: 's2' }], // same tenant, different site
    ]);
    app = await buildApp(pool);
    const res = await request(app.getHttpServer())
      .get('/devices/d1')
      .set('Authorization', `Bearer ${sign('dev:a@b.com')}`);
    expect(res.status).toBe(403);
  });

  it('200s a resource within the caller\'s site grant', async () => {
    const pool = new FakePool([
      [{ id: 'u1', tenant_id: 't1', email: 'a@b.com', display_name: 'A', role: 'site_manager' }],
      [{ tenant_scope_id: null, region_scope_id: null, site_scope_id: 's1' }],
      [{ tenant_id: 't1', region_id: null, site_id: 's1' }],
    ]);
    app = await buildApp(pool);
    const res = await request(app.getHttpServer())
      .get('/devices/d1')
      .set('Authorization', `Bearer ${sign('dev:a@b.com')}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: 'd1' });
  });

  it('200s platform_admin against a resource in any tenant, no grants needed', async () => {
    const pool = new FakePool([
      [{ id: 'u1', tenant_id: null, email: 'admin@glance.io', display_name: 'Admin', role: 'platform_admin' }],
      [], // no grant rows for platform_admin
      [{ tenant_id: 't-any', region_id: null, site_id: 's-any' }],
    ]);
    app = await buildApp(pool);
    const res = await request(app.getHttpServer())
      .get('/devices/d1')
      .set('Authorization', `Bearer ${sign('dev:admin@glance.io')}`);
    expect(res.status).toBe(200);
  });
});
