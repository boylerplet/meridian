import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';

import { IS_PUBLIC_KEY } from './auth.constants';
import { ROLES_KEY } from './roles.decorator';
import type { UserRole } from './types';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const roles = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [context.getHandler(), context.getClass()]);
    if (!roles || roles.length === 0) return true;

    const req = context.switchToHttp().getRequest<Request>();
    if (!req.user) throw new UnauthorizedException();
    if (!roles.includes(req.user.role)) {
      throw new ForbiddenException(`requires role: ${roles.join(' or ')}`);
    }
    return true;
  }
}
