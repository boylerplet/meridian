import { Module } from '@nestjs/common';

import { MachineTypeRegistryModule } from '../machine-types/machine-type-registry.module';
import { TelemetryModule } from '../telemetry/telemetry.module';
import { BatchDetectionSchedulerService } from './batch-detection-scheduler.service';
import { ProcessRunsController } from './process-runs.controller';
import { ProcessRunsService } from './process-runs.service';

@Module({
  imports: [TelemetryModule, MachineTypeRegistryModule],
  controllers: [ProcessRunsController],
  providers: [ProcessRunsService, BatchDetectionSchedulerService],
})
export class ProcessRunsModule {}
