import { CanActivate, ExecutionContext, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { Pool } from 'pg';

import { PLATFORM_DB_POOL } from '../database/database.constants';
import { AUTH_TOKEN_VERIFIER, IS_PUBLIC_KEY } from './auth.constants';
import type { AuthTokenVerifier, UserGrant } from './types';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(AUTH_TOKEN_VERIFIER) private readonly verifier: AuthTokenVerifier,
    @Inject(PLATFORM_DB_POOL) private readonly pool: Pool,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<Request>();
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      throw new UnauthorizedException('missing bearer token');
    }
    const token = authHeader.slice('Bearer '.length);
    const { sub } = await this.verifier.verify(token);

    const userResult = await this.pool.query(
      `SELECT id, tenant_id, email, display_name, role
       FROM users
       WHERE idp_subject = $1 AND deactivated_at IS NULL`,
      [sub],
    );
    const userRow = userResult.rows[0];
    if (!userRow) {
      throw new UnauthorizedException('token is valid but not recognized as a Meridian user');
    }

    const grantsResult = await this.pool.query(
      `SELECT tenant_scope_id, region_scope_id, site_scope_id FROM user_grants WHERE user_id = $1`,
      [userRow.id],
    );
    const grants: UserGrant[] = grantsResult.rows.map((r) => ({
      tenantScopeId: r.tenant_scope_id,
      regionScopeId: r.region_scope_id,
      siteScopeId: r.site_scope_id,
    }));

    req.user = {
      userId: userRow.id,
      tenantId: userRow.tenant_id,
      role: userRow.role,
      email: userRow.email,
      displayName: userRow.display_name,
      grants,
    };
    return true;
  }
}
