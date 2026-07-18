import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';

import { MachineTypeRegistry } from '../machine-types/machine-type-registry.service';

@Injectable()
export class BatchDetectionSchedulerService {
  private readonly logger = new Logger(BatchDetectionSchedulerService.name);
  // Single-VM V1 (see main-api-requirements.md) — an in-memory guard is
  // correct here. Would need a Postgres advisory lock if this service is
  // ever scaled horizontally, to avoid duplicate process_runs rows.
  private running = false;

  constructor(private readonly registry: MachineTypeRegistry) {}

  @Cron(CronExpression.EVERY_5_MINUTES)
  async handleCron(): Promise<void> {
    if (this.running) {
      this.logger.warn('batch detection tick skipped — previous run still in progress');
      return;
    }
    this.running = true;
    try {
      for (const ext of this.registry.all()) {
        if (!ext.batchDetector) continue;
        await ext.batchDetector.runDetection();
      }
    } finally {
      this.running = false;
    }
  }
}
