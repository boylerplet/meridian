import { Controller, ForbiddenException, Get, Query, Res } from '@nestjs/common';
import type { Response } from 'express';

import { CurrentUser } from '../auth/current-user.decorator';
import { Roles } from '../auth/roles.decorator';
import type { AuthenticatedUser, ResourceScopeChain } from '../auth/types';
import { isWithinGrant } from '../common/grant-check';
import { ResourceScope } from '../common/resource-scope.decorator';
import { ResourceScopeService } from '../common/resource-scope.service';
import { ScopedBy } from '../common/scoped-by.decorator';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import {
  auditLogQuerySchema,
  deviceExportQuerySchema,
  siteExportQuerySchema,
  type AuditLogQueryDto,
  type DeviceExportQueryDto,
  type SiteExportQueryDto,
} from './reports.dto';
import { ReportsService } from './reports.service';

const AUDIT_LOG_ROLES = ['platform_admin', 'org_admin', 'regional_manager', 'site_manager'] as const;

@Controller()
export class ReportsController {
  constructor(
    private readonly reports: ReportsService,
    private readonly resourceScope: ResourceScopeService,
  ) {}

  // deviceId is a query param, not a path param — @ScopedBy can't key off
  // it, so the grant check happens manually, same pattern as process-runs
  // compare.
  @Get('reports/telemetry-export')
  async exportDevice(
    @Query(new ZodValidationPipe(deviceExportQuerySchema)) query: DeviceExportQueryDto,
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) res: Response,
  ) {
    const chain = await this.resourceScope.resolve('device', query.deviceId);
    if (!chain || !isWithinGrant(user, chain)) throw new ForbiddenException();

    const csv = await this.reports.exportDeviceDay(query.deviceId, query.date, user.userId, chain.tenantId);
    res.set({
      'Content-Type': 'text/csv',
      'Content-Disposition': `attachment; filename="${query.deviceId}-${query.date}.csv"`,
    });
    return csv;
  }

  @ScopedBy('site')
  @Get('sites/:id/telemetry-export')
  async exportSite(
    @Query(new ZodValidationPipe(siteExportQuerySchema)) query: SiteExportQueryDto,
    @CurrentUser() user: AuthenticatedUser,
    @ResourceScope() scope: ResourceScopeChain,
    @Res({ passthrough: true }) res: Response,
  ) {
    const csv = await this.reports.exportSiteRange(
      scope.siteId as string,
      query.from,
      query.to,
      query.machineType,
      user.userId,
      scope.tenantId,
    );
    res.set({
      'Content-Type': 'text/csv',
      'Content-Disposition': `attachment; filename="${scope.siteId}-export.csv"`,
    });
    return csv;
  }

  @Roles(...AUDIT_LOG_ROLES)
  @Get('audit-log')
  auditLog(@CurrentUser() user: AuthenticatedUser, @Query(new ZodValidationPipe(auditLogQuerySchema)) query: AuditLogQueryDto) {
    const tenantId = user.role === 'platform_admin' ? null : user.tenantId;
    return this.reports.queryAuditLog(tenantId, query);
  }
}
