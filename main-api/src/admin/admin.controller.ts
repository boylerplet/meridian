import { Controller, Get, Query } from '@nestjs/common';

import { CurrentUser } from '../auth/current-user.decorator';
import { Roles } from '../auth/roles.decorator';
import type { AuthenticatedUser } from '../auth/types';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { auditLogQuerySchema, type AuditLogQueryDto } from '../reports/reports.dto';
import { ReportsService } from '../reports/reports.service';

@Controller('admin')
export class AdminController {
  constructor(private readonly reports: ReportsService) {}

  // "Top shipped level" (memory-bank/frontend-requirements.md) isn't a
  // stored fact anywhere — it's a frontend nav-rendering concept (which
  // levels are built for a given client). This just scopes to the caller's
  // own tenant, same as the plain GET /audit-log — no shipped-level logic
  // invented server-side that the schema can't actually back up.
  @Roles('platform_admin', 'org_admin', 'regional_manager', 'site_manager')
  @Get('audit-log')
  auditLog(@CurrentUser() user: AuthenticatedUser, @Query(new ZodValidationPipe(auditLogQuerySchema)) query: AuditLogQueryDto) {
    const tenantId = user.role === 'platform_admin' ? null : user.tenantId;
    return this.reports.queryAuditLog(tenantId, query);
  }
}
