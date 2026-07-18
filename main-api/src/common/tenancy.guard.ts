import { CanActivate, ExecutionContext, ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';

import { IS_PUBLIC_KEY } from '../auth/auth.constants';
import { isWithinGrant } from './grant-check';
import { ResourceScopeService } from './resource-scope.service';
import { SCOPED_BY_KEY, type ScopedByMeta } from './scoped-by.decorator';

@Injectable()
export class TenancyGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly resourceScope: ResourceScopeService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<Request>();
    const user = req.user;
    // Defensive only — JwtAuthGuard runs first (registered before this guard
    // in AppModule) and always populates req.user or throws.
    if (!user) throw new UnauthorizedException();

    const meta = this.reflector.getAllAndOverride<ScopedByMeta>(SCOPED_BY_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    // No @ScopedBy on this route (e.g. a list endpoint like `GET /sites`) —
    // there's no single resource to check against grants here; the handler
    // itself is responsible for filtering its result set by user.grants.
    if (!meta) return true;

    const resourceId = req.params[meta.param];
    if (typeof resourceId !== 'string') throw new NotFoundException();
    const chain = await this.resourceScope.resolve(meta.kind, resourceId);
    if (!chain) throw new NotFoundException();

    // The X-Tenant-Id override header exists for a future "switch tenant" UI
    // affordance; not consumed here since platform_admin's read-scoping
    // (via isWithinGrant) is already unrestricted.
    if (!isWithinGrant(user, chain)) {
      throw new ForbiddenException(user.tenantId !== chain.tenantId ? 'cross-tenant access denied' : 'resource outside your granted scope');
    }

    req.resourceScope = chain;
    return true;
  }
}
