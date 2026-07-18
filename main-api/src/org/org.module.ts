import { Module } from '@nestjs/common';

import { DevicesController } from './devices.controller';
import { MachineTypesController } from './machine-types.controller';
import { RegionsController } from './regions.controller';
import { SitesController } from './sites.controller';
import { TenantsController } from './tenants.controller';

@Module({
  controllers: [TenantsController, RegionsController, SitesController, DevicesController, MachineTypesController],
})
export class OrgModule {}
