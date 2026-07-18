import { Global, Module } from '@nestjs/common';

import { ResourceScopeService } from './resource-scope.service';
import { TenancyGuard } from './tenancy.guard';

@Global()
@Module({
  providers: [ResourceScopeService, TenancyGuard],
  exports: [ResourceScopeService, TenancyGuard],
})
export class CommonModule {}
