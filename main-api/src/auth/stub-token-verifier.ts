import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import jwt from 'jsonwebtoken';

import { APP_CONFIG } from '../config/config.constants';
import type { AppConfig } from '../config/env.schema';
import type { AuthTokenVerifier, VerifiedIdentity } from './types';

// Stands in for real Keycloak/Authentik OIDC verification — mints/verifies a
// locally-signed JWT whose only claim that matters is `sub`, matching what a
// real OIDC token's subject claim would give us. Everything else
// (tenant/role/grants) is resolved from `users`/`user_grants` by JwtAuthGuard,
// never carried in this token — see auth/types.ts's comment on why.
@Injectable()
export class StubTokenVerifier implements AuthTokenVerifier {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  async verify(token: string): Promise<VerifiedIdentity> {
    try {
      const payload = jwt.verify(token, this.config.AUTH_JWT_SECRET);
      if (typeof payload === 'string' || typeof payload.sub !== 'string' || payload.sub.length === 0) {
        throw new Error('token missing sub claim');
      }
      return { sub: payload.sub };
    } catch {
      throw new UnauthorizedException('invalid or expired token');
    }
  }

  /** Only used by the dev-login route (see auth.controller.ts) — never called once real OIDC lands. */
  sign(sub: string): string {
    return jwt.sign({ sub }, this.config.AUTH_JWT_SECRET, { expiresIn: '12h' });
  }
}
