import { Test } from '@nestjs/testing';
import { describe, expect, it } from 'vitest';

import { PLATFORM_DB_POOL, TIMESCALE_DB_POOL } from '../src/database/database.constants';
import { MachineTypeRegistry } from '../src/machine-types/machine-type-registry.service';
import { MACHINE_TYPE_EXTENSIONS } from '../src/machine-types/machine-type.constants';
import { TENANT_DASHBOARD_OVERRIDES, tenantOverrideKey } from '../src/machine-types/tenant-dashboard-overrides';
import type { MachineTypeExtension } from '../src/machine-types/types';
import { TeaWitheringKpiProvider } from '../src/machine-types/tea-withering/tea-withering-kpi.provider';
import { TelemetryService } from '../src/telemetry/telemetry.service';
import { FakePool } from './fakePool';

describe('MachineTypeRegistry', () => {
  it('dispatches getDeviceKpis to the matching extension', async () => {
    const platformPool = new FakePool([[{ key: 'tea_withering' }]]);
    const fakeExtension: MachineTypeExtension = {
      machineTypeKey: 'tea_withering',
      kpiProvider: {
        getDeviceKpis: async () => [{ key: 'x', label: 'X', value: 1 }],
        getSiteKpis: async () => [],
      },
    };
    const moduleRef = await Test.createTestingModule({
      providers: [
        MachineTypeRegistry,
        { provide: MACHINE_TYPE_EXTENSIONS, useValue: [fakeExtension] },
        { provide: PLATFORM_DB_POOL, useValue: platformPool },
      ],
    }).compile();
    const registry = moduleRef.get(MachineTypeRegistry);
    await moduleRef.init();

    const kpis = await registry.getDeviceKpis('d1');
    expect(kpis).toEqual([{ key: 'x', label: 'X', value: 1 }]);
    expect(platformPool.calls[0].values).toEqual(['d1']);
  });

  it('returns an empty array for a machine type with no kpiProvider', async () => {
    const platformPool = new FakePool([[{ key: 'gas_detection' }]]);
    const moduleRef = await Test.createTestingModule({
      providers: [
        MachineTypeRegistry,
        { provide: MACHINE_TYPE_EXTENSIONS, useValue: [] }, // no extension registered at all
        { provide: PLATFORM_DB_POOL, useValue: platformPool },
      ],
    }).compile();
    const registry = moduleRef.get(MachineTypeRegistry);
    await moduleRef.init();

    expect(await registry.getDeviceKpis('d1')).toEqual([]);
  });

  it('falls back to a generic dashboard config derived from machine_type_metrics', async () => {
    const platformPool = new FakePool([
      [{ key: 'gas_detection' }],
      [{ metric_id: 'methane_ppm', unit: 'ppm' }],
    ]);
    const moduleRef = await Test.createTestingModule({
      providers: [
        MachineTypeRegistry,
        { provide: MACHINE_TYPE_EXTENSIONS, useValue: [] },
        { provide: PLATFORM_DB_POOL, useValue: platformPool },
      ],
    }).compile();
    const registry = moduleRef.get(MachineTypeRegistry);
    await moduleRef.init();

    const config = await registry.getDashboardConfig('mt-gas');
    expect(config).toEqual({
      kpiBlockLabel: 'gas_detection',
      charts: [{ metricId: 'methane_ppm', label: 'methane_ppm', unit: 'ppm', chartType: 'line' }],
    });
  });

  it('returns a tenant-specific override when one is registered, bypassing the machine-type default', async () => {
    const platformPool = new FakePool([[{ key: 'tea_withering' }], [{ slug: 'acme-tea' }]]);
    const key = tenantOverrideKey('acme-tea', 'tea_withering');
    TENANT_DASHBOARD_OVERRIDES[key] = {
      kpiBlockLabel: 'Acme Custom',
      charts: [{ metricId: 'loadcell_1', label: 'Load 1', unit: 'grams', chartType: 'line' }],
    };
    try {
      const moduleRef = await Test.createTestingModule({
        providers: [
          MachineTypeRegistry,
          { provide: MACHINE_TYPE_EXTENSIONS, useValue: [] },
          { provide: PLATFORM_DB_POOL, useValue: platformPool },
        ],
      }).compile();
      const registry = moduleRef.get(MachineTypeRegistry);
      await moduleRef.init();

      const config = await registry.getDashboardConfig('mt-tea', 'tenant-1');
      expect(config).toEqual(TENANT_DASHBOARD_OVERRIDES[key]);
    } finally {
      delete TENANT_DASHBOARD_OVERRIDES[key];
    }
  });

  it('falls through to the machine-type default/generic fallback when no tenant override is registered', async () => {
    const platformPool = new FakePool([
      [{ key: 'gas_detection' }],
      [{ slug: 'acme-tea' }],
      [{ metric_id: 'methane_ppm', unit: 'ppm' }],
    ]);
    const moduleRef = await Test.createTestingModule({
      providers: [
        MachineTypeRegistry,
        { provide: MACHINE_TYPE_EXTENSIONS, useValue: [] },
        { provide: PLATFORM_DB_POOL, useValue: platformPool },
      ],
    }).compile();
    const registry = moduleRef.get(MachineTypeRegistry);
    await moduleRef.init();

    const config = await registry.getDashboardConfig('mt-gas', 'tenant-1');
    expect(config.kpiBlockLabel).toBe('gas_detection');
  });
});

describe('TeaWitheringKpiProvider', () => {
  it('getDeviceKpis reads current telemetry and any open process_run', async () => {
    const timescalePool = new FakePool([
      [
        { metric_id: 'current_moisture_pct', value: 64.2, flagged: false, time: '2026-07-15T10:00:00Z' },
        { metric_id: 'target_moisture_pct', value: 60, flagged: false, time: '2026-07-15T10:00:00Z' },
      ],
    ]);
    const platformPool = new FakePool([[{ started_at: new Date(Date.now() - 90 * 60000).toISOString() }]]);

    const moduleRef = await Test.createTestingModule({
      providers: [
        TeaWitheringKpiProvider,
        TelemetryService,
        { provide: TIMESCALE_DB_POOL, useValue: timescalePool },
        { provide: PLATFORM_DB_POOL, useValue: platformPool },
      ],
    }).compile();
    const provider = moduleRef.get(TeaWitheringKpiProvider);

    const kpis = await provider.getDeviceKpis('d1');
    expect(kpis).toEqual([
      { key: 'current_moisture', label: 'Current Moisture', value: 64.2, unit: '%' },
      { key: 'target_moisture', label: 'Target Moisture', value: 60, unit: '%' },
      { key: 'batch_elapsed', label: 'Batch Elapsed', value: 90, unit: 'min' },
    ]);
    expect(platformPool.calls[0].text).toMatch(/status = 'in_progress'/);
  });

  it('getSiteKpis counts completed-today and active runs across the site\'s devices', async () => {
    const platformPool = new FakePool([[{ count: '3' }], [{ count: '1' }]]);
    const moduleRef = await Test.createTestingModule({
      providers: [
        TeaWitheringKpiProvider,
        TelemetryService,
        { provide: TIMESCALE_DB_POOL, useValue: new FakePool() },
        { provide: PLATFORM_DB_POOL, useValue: platformPool },
      ],
    }).compile();
    const provider = moduleRef.get(TeaWitheringKpiProvider);

    const kpis = await provider.getSiteKpis('s1', ['d1', 'd2']);
    expect(kpis).toEqual([
      { key: 'batches_completed_today', label: 'Batches Completed Today', value: 3 },
      { key: 'active_batches', label: 'Active Batches', value: 1 },
    ]);
    expect(platformPool.calls[0].values).toEqual([['d1', 'd2']]);
  });
});
