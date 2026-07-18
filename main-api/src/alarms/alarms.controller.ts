import { Controller, Get, NotFoundException, Param, Patch, Query } from '@nestjs/common';

import { CurrentUser } from '../auth/current-user.decorator';
import { Roles } from '../auth/roles.decorator';
import type { AuthenticatedUser } from '../auth/types';
import { ScopedBy } from '../common/scoped-by.decorator';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { AlarmsService } from './alarms.service';
import { alarmListQuerySchema, type AlarmListQueryDto } from './alarms.dto';

const ACK_RESOLVE_ROLES = ['platform_admin', 'org_admin', 'regional_manager', 'site_manager'] as const;

@Controller()
export class AlarmsController {
  constructor(private readonly alarms: AlarmsService) {}

  // Global reference data (Glance-authored, no per-tenant override in V1) —
  // no @ScopedBy, any authenticated user can read.
  @Get('alarm-rules')
  listRules() {
    return this.alarms.listRules();
  }

  @Get('alarm-rules/:id')
  async getRule(@Param('id') id: string) {
    const rule = await this.alarms.getRule(id);
    if (!rule) throw new NotFoundException();
    return rule;
  }

  @ScopedBy('site')
  @Get('sites/:id/alarms')
  listForSite(@Param('id') id: string, @Query(new ZodValidationPipe(alarmListQuerySchema)) query: AlarmListQueryDto) {
    return this.alarms.listForSite(id, query);
  }

  @ScopedBy('device')
  @Get('devices/:id/alarms')
  listForDevice(@Param('id') id: string) {
    return this.alarms.listForDevice(id);
  }

  @ScopedBy('alarm')
  @Get('alarms/:id')
  async getOne(@Param('id') id: string) {
    const alarm = await this.alarms.getOne(id);
    if (!alarm) throw new NotFoundException();
    return alarm;
  }

  @Roles(...ACK_RESOLVE_ROLES)
  @ScopedBy('alarm')
  @Patch('alarms/:id/acknowledge')
  acknowledge(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.alarms.acknowledge(id, user.userId);
  }

  @Roles(...ACK_RESOLVE_ROLES)
  @ScopedBy('alarm')
  @Patch('alarms/:id/resolve')
  resolve(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.alarms.resolveAlarm(id, user.userId);
  }
}
