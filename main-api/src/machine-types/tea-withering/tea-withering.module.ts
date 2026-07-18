import { Module } from '@nestjs/common';

import { TelemetryModule } from '../../telemetry/telemetry.module';
import { TEA_WITHERING_EXTENSION } from '../machine-type.constants';
import type { MachineTypeExtension } from '../types';
import { TeaWitheringBatchDetector } from './tea-withering-batch-detector';
import { TeaWitheringDashboardConfigProvider } from './tea-withering-dashboard-config.provider';
import { TeaWitheringKpiProvider } from './tea-withering-kpi.provider';

@Module({
  imports: [TelemetryModule],
  providers: [
    TeaWitheringKpiProvider,
    TeaWitheringBatchDetector,
    {
      provide: TEA_WITHERING_EXTENSION,
      useFactory: (kpiProvider: TeaWitheringKpiProvider, batchDetector: TeaWitheringBatchDetector): MachineTypeExtension => ({
        machineTypeKey: 'tea_withering',
        kpiProvider,
        batchDetector,
        dashboardConfigProvider: new TeaWitheringDashboardConfigProvider(),
      }),
      inject: [TeaWitheringKpiProvider, TeaWitheringBatchDetector],
    },
  ],
  exports: [TEA_WITHERING_EXTENSION],
})
export class TeaWitheringModule {}
