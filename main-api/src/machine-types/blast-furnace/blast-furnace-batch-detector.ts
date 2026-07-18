import { Injectable, Logger } from '@nestjs/common';

import type { BatchDetector } from '../types';

/**
 * A registered, documented no-op — not an omission. Confirmed against
 * mock-data-generator/config/machine_types/blast_furnace.yaml: zero
 * cycle_edge/cycle_trend metrics, no batch_cycle_ticks — no batch-boundary
 * signal exists for Blast Furnace today (unlike Tea Withering's
 * recipe_start/recipe_end pulses). ProcessRunsModule's cron calls every
 * registered machine type's detector uniformly; this one simply has nothing
 * to detect until a real signal is designed for this machine type.
 */
@Injectable()
export class BlastFurnaceBatchDetector implements BatchDetector {
  private readonly logger = new Logger(BlastFurnaceBatchDetector.name);
  private warned = false;

  async runDetection(): Promise<void> {
    if (!this.warned) {
      this.logger.warn('Blast Furnace batch detection is a no-op — no batch-boundary signal exists in mock-data-generator yet.');
      this.warned = true;
    }
  }
}
