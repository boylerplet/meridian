import { Injectable } from '@nestjs/common';

import { TelemetryService } from '../../telemetry/telemetry.service';
import type { KpiCard, KpiProvider } from '../types';

@Injectable()
export class BlastFurnaceKpiProvider implements KpiProvider {
  constructor(private readonly telemetry: TelemetryService) {}

  async getDeviceKpis(deviceId: string): Promise<KpiCard[]> {
    const current = await this.telemetry.getCurrent(deviceId);
    const byMetric = new Map(current.map((c) => [c.metricId, c.value]));
    const avgZoneTemp = average(['zone1_temp', 'zone2_temp', 'zone3_temp'].map((m) => byMetric.get(m)));

    return [
      { key: 'avg_zone_temp', label: 'Avg Zone Temp', value: avgZoneTemp ?? '—', unit: 'celsius' },
      { key: 'fuel_flow', label: 'Fuel Flow', value: byMetric.get('fuel_flow') ?? '—', unit: 'm3/h' },
      { key: 'oxygen_enrichment', label: 'Oxygen Enrichment', value: byMetric.get('oxygen_enrichment') ?? '—', unit: '%' },
    ];
  }

  async getSiteKpis(_siteId: string, deviceIds: string[]): Promise<KpiCard[]> {
    if (deviceIds.length === 0) return [];
    const perDevice = await Promise.all(deviceIds.map((id) => this.getDeviceKpis(id)));
    const fuelFlows = perDevice
      .map((kpis) => kpis.find((k) => k.key === 'fuel_flow')?.value)
      .filter((v): v is number => typeof v === 'number');
    const avgFuelFlow = average(fuelFlows);

    return [
      { key: 'devices_reporting', label: 'Devices Reporting', value: deviceIds.length },
      { key: 'avg_fuel_flow', label: 'Avg Fuel Flow', value: avgFuelFlow ?? '—', unit: 'm3/h' },
    ];
  }
}

function average(values: (number | undefined | null)[]): number | null {
  const nums = values.filter((v): v is number => typeof v === 'number');
  if (nums.length === 0) return null;
  return Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10) / 10;
}
