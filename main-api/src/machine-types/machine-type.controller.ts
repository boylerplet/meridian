import { Controller, Get, Param } from '@nestjs/common';

import { CurrentUser } from '../auth/current-user.decorator';
import type { AuthenticatedUser } from '../auth/types';
import { ScopedBy } from '../common/scoped-by.decorator';
import { MachineTypeRegistry } from './machine-type-registry.service';

@Controller()
export class MachineTypeKpiController {
  constructor(private readonly registry: MachineTypeRegistry) {}

  @ScopedBy('device')
  @Get('devices/:id/kpis')
  deviceKpis(@Param('id') id: string) {
    return this.registry.getDeviceKpis(id);
  }

  @ScopedBy('site')
  @Get('sites/:id/kpis')
  siteKpis(@Param('id') id: string) {
    return this.registry.getSiteKpis(id);
  }

  // machine_types is global reference data (see org/machine-types.controller.ts) — no
  // @ScopedBy. tenantId still flows through so a tenant-specific dashboard override
  // (see tenant-dashboard-overrides.ts) can apply; platform_admin has no tenantId,
  // so they always see the machine-type default, never a tenant override.
  @Get('machine-types/:id/dashboard-config')
  dashboardConfig(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.registry.getDashboardConfig(id, user.tenantId ?? undefined);
  }
}
