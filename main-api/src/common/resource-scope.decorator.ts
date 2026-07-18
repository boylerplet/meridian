import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

import type { ResourceScopeChain } from '../auth/types';

// Reads the chain TenancyGuard already resolved for any @ScopedBy() route —
// avoids a second DB round-trip in handlers that just need the tenant/site
// id it already looked up (e.g. reports.controller.ts's site export, which
// needs the resource's tenant_id for the audit_log row).
export const ResourceScope = createParamDecorator((_: unknown, ctx: ExecutionContext): ResourceScopeChain => {
  const req = ctx.switchToHttp().getRequest<Request>();
  return req.resourceScope as ResourceScopeChain;
});
