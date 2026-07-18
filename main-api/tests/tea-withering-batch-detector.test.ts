import { Test } from '@nestjs/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { APP_CONFIG } from '../src/config/config.constants';
import type { AppConfig } from '../src/config/env.schema';
import { PLATFORM_DB_POOL, TIMESCALE_DB_POOL } from '../src/database/database.constants';
import { TeaWitheringBatchDetector } from '../src/machine-types/tea-withering/tea-withering-batch-detector';
import { FakePool } from './fakePool';

const CONFIG: AppConfig = {
  NODE_ENV: 'test',
  PORT: 4100,
  PLATFORM_DB_HOST: 'x',
  PLATFORM_DB_PORT: 5432,
  PLATFORM_DB_NAME: 'x',
  PLATFORM_DB_USER: 'x',
  PLATFORM_DB_PASSWORD: 'x',
  PLATFORM_DB_POOL_MAX: 10,
  TIMESCALE_DB_HOST: 'x',
  TIMESCALE_DB_PORT: 5432,
  TIMESCALE_DB_NAME: 'x',
  TIMESCALE_DB_USER: 'x',
  TIMESCALE_DB_PASSWORD: 'x',
  TIMESCALE_DB_POOL_MAX: 10,
  AUTH_JWT_SECRET: 'x',
  ENABLE_DEV_LOGIN: false,
  BATCH_DETECTOR_INITIAL_LOOKBACK_HOURS: 24,
};

async function buildDetector(platformPool: FakePool, timescalePool: FakePool): Promise<TeaWitheringBatchDetector> {
  const moduleRef = await Test.createTestingModule({
    providers: [
      TeaWitheringBatchDetector,
      { provide: APP_CONFIG, useValue: CONFIG },
      { provide: PLATFORM_DB_POOL, useValue: platformPool },
      { provide: TIMESCALE_DB_POOL, useValue: timescalePool },
    ],
  }).compile();
  return moduleRef.get(TeaWitheringBatchDetector);
}

describe('TeaWitheringBatchDetector', () => {
  beforeEach(() => {
    vi.useRealTimers();
  });

  it('opens a run on recipe_start, closes it on recipe_end with real details', async () => {
    const platformPool = new FakePool([
      [{ id: 'd1', tenant_id: 't1', machine_type_id: 'mt1' }], // device list
      [], // no open run
      [{ last: null }], // no completed runs → cold-start lookback
      [{ id: 'run1' }], // INSERT ... RETURNING id
      [], // UPDATE (no RETURNING used)
    ]);
    const timescalePool = new FakePool([
      [
        { time: '2026-07-15T05:00:00Z', metric_id: 'recipe_start' },
        { time: '2026-07-15T08:00:00Z', metric_id: 'recipe_end' },
      ],
      [{ metric_id: 'current_moisture_pct', value: 78.1 }, { metric_id: 'loadcell_1', value: 198.4 }], // nearestValues(start)
      [{ metric_id: 'current_moisture_pct', value: 64.9 }, { metric_id: 'loadcell_1', value: 125.9 }], // nearestValues(end)
    ]);

    const detector = await buildDetector(platformPool, timescalePool);
    await detector.runDetection();

    expect(platformPool.calls[3].text).toMatch(/INSERT INTO process_runs/);
    expect(platformPool.calls[3].values).toEqual(['t1', 'd1', 'mt1', '2026-07-15T05:00:00Z']);

    expect(platformPool.calls[4].text).toMatch(/UPDATE process_runs SET status = 'completed'/);
    const [runId, endedAt, detailsJson] = platformPool.calls[4].values as [string, string, string];
    expect(runId).toBe('run1');
    expect(endedAt).toBe('2026-07-15T08:00:00Z');
    const details = JSON.parse(detailsJson);
    expect(details).toMatchObject({
      initial_moisture_pct: 78.1,
      final_moisture_pct: 64.9,
      moisture_loss_pct: 13.2,
      duration_seconds: 10800,
    });
  });

  it('skips a recipe_start while a run is already open, without a second INSERT', async () => {
    const platformPool = new FakePool([
      [{ id: 'd1', tenant_id: 't1', machine_type_id: 'mt1' }],
      [{ id: 'run-existing', started_at: '2026-07-15T05:00:00Z' }], // already open
    ]);
    const timescalePool = new FakePool([
      [{ time: '2026-07-15T05:30:00Z', metric_id: 'recipe_start' }], // a second start pulse, anomalous
    ]);

    const detector = await buildDetector(platformPool, timescalePool);
    await detector.runDetection();

    // Only the initial devices-list + open-run-lookup queries — no INSERT, no cursor-fallback query.
    expect(platformPool.calls).toHaveLength(2);
  });

  it('skips a recipe_end with nothing open, without an UPDATE', async () => {
    const platformPool = new FakePool([
      [{ id: 'd1', tenant_id: 't1', machine_type_id: 'mt1' }],
      [], // no open run
      [{ last: '2026-07-14T00:00:00Z' }], // resumes from last completed run's end
    ]);
    const timescalePool = new FakePool([[{ time: '2026-07-15T05:00:00Z', metric_id: 'recipe_end' }]]);

    const detector = await buildDetector(platformPool, timescalePool);
    await detector.runDetection();

    expect(platformPool.calls).toHaveLength(3); // no INSERT/UPDATE beyond the 3 lookups
    expect(platformPool.calls[2].values).toEqual(['d1']);
  });

  it('resumes the cursor from the open run\'s started_at, not from history', async () => {
    const platformPool = new FakePool([
      [{ id: 'd1', tenant_id: 't1', machine_type_id: 'mt1' }],
      [{ id: 'run-open', started_at: '2026-07-15T05:00:00Z' }],
    ]);
    const timescalePool = new FakePool([[]]); // no new events yet

    const detector = await buildDetector(platformPool, timescalePool);
    await detector.runDetection();

    expect(timescalePool.calls[0].values).toEqual(['t1', 'd1', '2026-07-15T05:00:00Z']);
  });
});
