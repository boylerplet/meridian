import type { DashboardConfig, DashboardConfigProvider } from '../types';

// Metric ids match mock-data-generator/config/machine_types/blast_furnace.yaml exactly.
export class BlastFurnaceDashboardConfigProvider implements DashboardConfigProvider {
  getDashboardConfig(): DashboardConfig {
    return {
      kpiBlockLabel: 'Blast Furnace',
      charts: [
        { metricId: 'zone1_temp', label: 'Zone 1 Temp', unit: 'celsius', chartType: 'line' },
        { metricId: 'zone2_temp', label: 'Zone 2 Temp', unit: 'celsius', chartType: 'line' },
        { metricId: 'zone3_temp', label: 'Zone 3 Temp', unit: 'celsius', chartType: 'line' },
        { metricId: 'fuel_flow', label: 'Fuel Flow', unit: 'cubic_meters_per_hour', chartType: 'line' },
        { metricId: 'oxygen_enrichment', label: 'Oxygen Enrichment', unit: 'percent', chartType: 'line' },
      ],
    };
  }
}
