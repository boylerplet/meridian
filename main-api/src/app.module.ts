import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';

import { AdminModule } from './admin/admin.module';
import { AlarmsModule } from './alarms/alarms.module';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard } from './auth/jwt-auth.guard';
import { RolesGuard } from './auth/roles.guard';
import { CommonModule } from './common/common.module';
import { TenancyGuard } from './common/tenancy.guard';
import { ConfigModule } from './config/config.module';
import { DatabaseModule } from './database/database.module';
import { HealthModule } from './health/health.module';
import { MachineTypeRegistryModule } from './machine-types/machine-type-registry.module';
import { OrgModule } from './org/org.module';
import { ProcessRunsModule } from './process-runs/process-runs.module';
import { ReportsModule } from './reports/reports.module';
import { TelemetryModule } from './telemetry/telemetry.module';

@Module({
  imports: [
    ConfigModule,
    ScheduleModule.forRoot(),
    DatabaseModule,
    CommonModule,
    AuthModule,
    HealthModule,
    OrgModule,
    TelemetryModule,
    MachineTypeRegistryModule,
    ProcessRunsModule,
    AlarmsModule,
    ReportsModule,
    AdminModule,
  ],
  providers: [
    // Order matters — Nest runs global APP_GUARDs in provider-registration
    // order. JwtAuthGuard populates req.user first; RolesGuard is a cheap
    // in-memory check that should reject before TenancyGuard spends a DB
    // round-trip resolving resource scope.
    { provide: APP_GUARD, useExisting: JwtAuthGuard },
    { provide: APP_GUARD, useExisting: RolesGuard },
    { provide: APP_GUARD, useExisting: TenancyGuard },
  ],
})
export class AppModule {}
