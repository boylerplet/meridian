import type { DashboardConfig, DashboardConfigProvider } from '../types';

// Metric ids match mock-data-generator/config/machine_types/tea_withering.yaml exactly.
export class TeaWitheringDashboardConfigProvider implements DashboardConfigProvider {
  getDashboardConfig(): DashboardConfig {
    return {
      kpiBlockLabel: 'Tea Withering',
      charts: [
        { metricId: 'current_moisture_pct', label: 'Moisture', unit: 'percent', chartType: 'line' },
        { metricId: 'loadcell_1', label: 'Loadcell 1', unit: 'grams', chartType: 'line' },
        { metricId: 'loadcell_2', label: 'Loadcell 2', unit: 'grams', chartType: 'line' },
        { metricId: 'loadcell_3', label: 'Loadcell 3', unit: 'grams', chartType: 'line' },
        { metricId: 'inlet_air_temp_f', label: 'Inlet Air Temp', unit: 'fahrenheit', chartType: 'line' },
      ],
    };
  }
}
