import { Body, Controller, Get, Inject, NotFoundException, Post } from '@nestjs/common';
import type { Pool } from 'pg';

import { APP_CONFIG } from '../config/config.constants';
import type { AppConfig } from '../config/env.schema';
import { PLATFORM_DB_POOL } from '../database/database.constants';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { CurrentUser } from './current-user.decorator';
import { devLoginSchema, type DevLoginDto } from './dev-login.dto';
import { Public } from './public.decorator';
import { StubTokenVerifier } from './stub-token-verifier';
import type { AuthenticatedUser } from './types';

@Controller('auth')
export class AuthController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(PLATFORM_DB_POOL) private readonly pool: Pool,
    private readonly stubTokenVerifier: StubTokenVerifier,
  ) {}

  /**
   * Dev-only convenience: mints a stub JWT for any {email, role, ...scope},
   * find-or-creating the users/user_grants rows needed so the rest of the
   * app (which always resolves identity via users.idp_subject, never trusts
   * claims baked into the token) works exactly like it will against a real
   * IdP. Hard-disabled outside dev — see env.schema.ts's ENABLE_DEV_LOGIN
   * refine (boot fails if this is ever true in production) plus the runtime
   * check below (belt-and-suspenders: the flag can still be false in a
   * non-production env, and this route must not work then either).
   *
   * Known gap: Operator's grant is site-scoped, same as Site Manager — the
   * schema (postgres/schema.sql's user_grants) has no device-level scope
   * column, so "assigned device(s) only" per frontend-requirements.md isn't
   * enforceable at the grant level yet. Not invented around here.
   */
  @Public()
  @Post('dev-login')
  async devLogin(@Body(new ZodValidationPipe(devLoginSchema)) body: DevLoginDto) {
    if (!this.config.ENABLE_DEV_LOGIN) {
      throw new NotFoundException();
    }

    let tenantId: string | null = null;
    if (body.tenantSlug) {
      const tenantResult = await this.pool.query(
        `SELECT id FROM tenants WHERE slug = $1 AND deactivated_at IS NULL`,
        [body.tenantSlug],
      );
      if (tenantResult.rows.length === 0) {
        throw new NotFoundException(`no active tenant with slug '${body.tenantSlug}'`);
      }
      tenantId = tenantResult.rows[0].id;
    }

    const idpSubject = `dev:${body.email}`;
    const userResult = await this.pool.query(
      `INSERT INTO users (idp_subject, tenant_id, email, display_name, role)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (idp_subject)
       DO UPDATE SET tenant_id = EXCLUDED.tenant_id, display_name = EXCLUDED.display_name, role = EXCLUDED.role
       RETURNING id`,
      [idpSubject, tenantId, body.email, body.displayName, body.role],
    );
    const userId = userResult.rows[0].id;

    // Dev-login is a testing convenience, not a real onboarding flow — clear
    // and re-create the grant each call rather than trying to diff/upsert.
    await this.pool.query(`DELETE FROM user_grants WHERE user_id = $1`, [userId]);
    if (body.role === 'org_admin') {
      await this.pool.query(`INSERT INTO user_grants (user_id, tenant_scope_id) VALUES ($1, $2)`, [
        userId,
        tenantId,
      ]);
    } else if (body.role === 'regional_manager') {
      await this.pool.query(`INSERT INTO user_grants (user_id, region_scope_id) VALUES ($1, $2)`, [
        userId,
        body.regionId,
      ]);
    } else if (body.role === 'site_manager' || body.role === 'operator') {
      await this.pool.query(`INSERT INTO user_grants (user_id, site_scope_id) VALUES ($1, $2)`, [
        userId,
        body.siteId,
      ]);
    }
    // platform_admin gets no grant row — cross-tenant access is role-based, not grant-based.

    return { token: this.stubTokenVerifier.sign(idpSubject) };
  }

  @Get('me')
  me(@CurrentUser() user: AuthenticatedUser) {
    return {
      id: user.userId,
      email: user.email,
      displayName: user.displayName,
      role: user.role,
      tenantId: user.tenantId,
      grants: user.grants,
    };
  }
}
