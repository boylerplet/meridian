import { Module } from '@nestjs/common';

import { TelemetryModule } from '../../telemetry/telemetry.module';
import { BLAST_FURNACE_EXTENSION } from '../machine-type.constants';
import type { MachineTypeExtension } from '../types';
import { BlastFurnaceBatchDetector } from './blast-furnace-batch-detector';
import { BlastFurnaceDashboardConfigProvider } from './blast-furnace-dashboard-config.provider';
import { BlastFurnaceKpiProvider } from './blast-furnace-kpi.provider';

@Module({
  imports: [TelemetryModule],
  providers: [
    BlastFurnaceKpiProvider,
    BlastFurnaceBatchDetector,
    {
      provide: BLAST_FURNACE_EXTENSION,
      useFactory: (kpiProvider: BlastFurnaceKpiProvider, batchDetector: BlastFurnaceBatchDetector): MachineTypeExtension => ({
        machineTypeKey: 'blast_furnace',
        kpiProvider,
        batchDetector,
        dashboardConfigProvider: new BlastFurnaceDashboardConfigProvider(),
      }),
      inject: [BlastFurnaceKpiProvider, BlastFurnaceBatchDetector],
    },
  ],
  exports: [BLAST_FURNACE_EXTENSION],
})
export class BlastFurnaceModule {}
