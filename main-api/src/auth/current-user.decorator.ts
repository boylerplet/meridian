import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

import type { AuthenticatedUser } from './types';

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthenticatedUser => {
  const req = ctx.switchToHttp().getRequest<Request>();
  // JwtAuthGuard always runs before any handler using this decorator (global
  // guard) and throws if it can't populate req.user, so this is safe.
  return req.user as AuthenticatedUser;
});
