// Mock data — rebuilt against Meridian_Information_Architecture_v1.1.docx.
// Scope this round: Site level only. Region/Org intentionally not modeled — this client
// has nothing shipped above Site, and the IA doc is explicit that unshipped levels don't
// appear at all, not even as placeholders. CLIENTS is an array (of one, for now) so a
// second client with Region shipped can be added later without restructuring.

const CLIENTS = [
  { id: 'client-assam-tea', name: 'Assam Tea Estates Pvt Ltd', shippedLevels: ['site'] },
];
const CURRENT_CLIENT_ID = 'client-assam-tea';

const SITES = [
  { id: 'site-guwahati', clientId: 'client-assam-tea', name: 'Guwahati Factory', location: 'Guwahati, Assam', commissioned: '2019-03-12' },
];

// Home level = Site for this login, per IA §1.2 (Site Manager, no Region/Org shipped yet).
const CURRENT_USER = { name: 'Priya Sharma', role: 'Site Manager', roleKey: 'site_manager' };

// category is 'batch' or 'continuous' (IA §1/§10) — drives Process Runs vs Maintenance
// Windows panel visibility. Only batch-oriented types exist in this round (no Gas Detection
// yet — its metrics are still [placeholder]/unknown pending the PRD).
const TYPE_META = {
  tea_withering: { label: 'Tea Withering', category: 'batch' },
  blast_furnace: { label: 'Blast Furnace', category: 'batch' },
};

// Matches mock-data-generator/config/machine_types/*.yaml exactly.
const METRICS_BY_TYPE = {
  tea_withering: [
    { id: 'burner_temp', label: 'Burner Temperature', unit: '°C', min: 0, max: 120, nominal: 65, variance: 1.5 },
    { id: 'fan_speed', label: 'Fan Speed', unit: 'rpm', min: 0, max: 1500, nominal: 850, variance: 20 },
    { id: 'humidity', label: 'Chamber Humidity', unit: '%', min: 0, max: 100, nominal: 62, variance: 1.0 },
    { id: 'inlet_air_temp', label: 'Inlet Air Temperature', unit: '°C', min: 0, max: 80, nominal: 38, variance: 1.0 },
    { id: 'outlet_air_temp', label: 'Outlet Air Temperature', unit: '°C', min: 0, max: 80, nominal: 45, variance: 1.2 },
    { id: 'loadcell_1', label: 'Load Cell 1', unit: 'kg', min: 0, max: 500, nominal: 210, variance: 0.5 },
    { id: 'loadcell_2', label: 'Load Cell 2', unit: 'kg', min: 0, max: 500, nominal: 205, variance: 0.5 },
    { id: 'trough_temp', label: 'Trough Temperature', unit: '°C', min: 0, max: 100, nominal: 55, variance: 1.0 },
    { id: 'burner_fuel_flow', label: 'Burner Fuel Flow', unit: 'L/h', min: 0, max: 50, nominal: 22, variance: 0.8 },
    { id: 'withering_duration', label: 'Withering Duration', unit: 'min', min: 0, max: 1440, nominal: 840, variance: 1.0 },
  ],
  blast_furnace: [
    { id: 'zone1_temp', label: 'Zone 1 Temperature', unit: '°C', min: 800, max: 1600, nominal: 1250, variance: 15 },
    { id: 'zone2_temp', label: 'Zone 2 Temperature', unit: '°C', min: 800, max: 1600, nominal: 1300, variance: 15 },
    { id: 'zone3_temp', label: 'Zone 3 Temperature', unit: '°C', min: 800, max: 1600, nominal: 1200, variance: 15 },
    { id: 'fuel_flow', label: 'Fuel Flow', unit: 'm³/h', min: 0, max: 500, nominal: 280, variance: 5 },
    { id: 'air_pressure', label: 'Air Pressure', unit: 'kPa', min: 0, max: 300, nominal: 180, variance: 3 },
    { id: 'exhaust_temp', label: 'Exhaust Temperature', unit: '°C', min: 100, max: 800, nominal: 420, variance: 10 },
    { id: 'slag_rate', label: 'Slag Rate', unit: 'kg/h', min: 0, max: 1000, nominal: 450, variance: 8 },
    { id: 'iron_output_temp', label: 'Iron Output Temperature', unit: '°C', min: 1000, max: 1600, nominal: 1480, variance: 10 },
    { id: 'oxygen_enrichment', label: 'Oxygen Enrichment', unit: '%', min: 0, max: 40, nominal: 22, variance: 0.5 },
    { id: 'burden_weight', label: 'Burden Weight', unit: 'kg', min: 0, max: 5000, nominal: 3200, variance: 20 },
  ],
};

const PRIMARY_METRICS_BY_TYPE = {
  tea_withering: ['burner_temp', 'fan_speed', 'humidity', 'loadcell_1', 'loadcell_2'],
  blast_furnace: ['zone1_temp', 'zone2_temp', 'zone3_temp', 'fuel_flow'],
};

const OPERATORS = ['Rahul Deka', 'Anjali Bora', 'Manoj Gogoi'];

const RECIPE_TEMPLATE = { name: 'Assam Orthodox Standard', targetDurationMin: 840, targetHumidity: 60, targetBurnerTemp: 65 };

const DEVICES = [
  {
    id: 'tw-001', name: 'Tea Withering Unit 1', siteId: 'site-guwahati', machineType: 'tea_withering',
    status: 'running', lastSeen: '12s ago', uptimePct: 99.1, commissioned: '2020-02-10', lastMaintenance: '2026-05-18',
    operator: 'Rahul Deka',
    current: {
      burner_temp: { value: 66.2, flagged: false }, fan_speed: { value: 845, flagged: false },
      humidity: { value: 61.5, flagged: false }, inlet_air_temp: { value: 37.8, flagged: false },
      outlet_air_temp: { value: 44.6, flagged: false }, loadcell_1: { value: 212.4, flagged: false },
      loadcell_2: { value: 206.1, flagged: false }, trough_temp: { value: 54.7, flagged: false },
      burner_fuel_flow: { value: 21.8, flagged: false }, withering_duration: { value: 612, flagged: false },
    },
  },
  {
    id: 'tw-002', name: 'Tea Withering Unit 2', siteId: 'site-guwahati', machineType: 'tea_withering',
    status: 'warning', lastSeen: '8s ago', uptimePct: 97.4, commissioned: '2020-02-10', lastMaintenance: '2026-04-02',
    operator: 'Anjali Bora',
    current: {
      burner_temp: { value: 67.0, flagged: false }, fan_speed: { value: 1380, flagged: false },
      humidity: { value: 60.8, flagged: false }, inlet_air_temp: { value: 38.4, flagged: false },
      outlet_air_temp: { value: 46.0, flagged: false }, loadcell_1: { value: 208.9, flagged: false },
      loadcell_2: { value: 203.5, flagged: false }, trough_temp: { value: 55.9, flagged: false },
      burner_fuel_flow: { value: 23.1, flagged: false }, withering_duration: { value: 305, flagged: false },
    },
  },
  {
    id: 'tw-003', name: 'Tea Withering Unit 3', siteId: 'site-guwahati', machineType: 'tea_withering',
    status: 'alarm', lastSeen: '3s ago', uptimePct: 88.2, commissioned: '2021-08-22', lastMaintenance: '2026-03-11',
    operator: 'Manoj Gogoi',
    current: {
      burner_temp: { value: 124.6, flagged: true }, fan_speed: { value: 910, flagged: false },
      humidity: { value: 58.2, flagged: false }, inlet_air_temp: { value: 41.0, flagged: false },
      outlet_air_temp: { value: 69.4, flagged: false }, loadcell_1: { value: 201.3, flagged: false },
      loadcell_2: { value: 198.7, flagged: false }, trough_temp: { value: 63.4, flagged: false },
      burner_fuel_flow: { value: 27.9, flagged: false }, withering_duration: { value: 140, flagged: false },
    },
  },
  {
    id: 'bf-001', name: 'Blast Furnace Unit 1', siteId: 'site-guwahati', machineType: 'blast_furnace',
    status: 'running', lastSeen: '5s ago', uptimePct: 99.6, commissioned: '2018-11-04', lastMaintenance: '2026-06-01',
    operator: 'Rahul Deka',
    current: {
      zone1_temp: { value: 1245, flagged: false }, zone2_temp: { value: 1305, flagged: false },
      zone3_temp: { value: 1195, flagged: false }, fuel_flow: { value: 278, flagged: false },
      air_pressure: { value: 182, flagged: false }, exhaust_temp: { value: 415, flagged: false },
      slag_rate: { value: 445, flagged: false }, iron_output_temp: { value: 1475, flagged: false },
      oxygen_enrichment: { value: 21.8, flagged: false }, burden_weight: { value: 3180, flagged: false },
    },
  },
  {
    id: 'bf-002', name: 'Blast Furnace Unit 2', siteId: 'site-guwahati', machineType: 'blast_furnace',
    status: 'idle', lastSeen: '2h ago', uptimePct: 76.4, commissioned: '2018-11-04', lastMaintenance: '2026-01-29',
    operator: 'Anjali Bora',
    current: {
      zone1_temp: { value: 860, flagged: false }, zone2_temp: { value: 875, flagged: false },
      zone3_temp: { value: 850, flagged: false }, fuel_flow: { value: 0, flagged: false },
      air_pressure: { value: 20, flagged: false }, exhaust_temp: { value: 140, flagged: false },
      slag_rate: { value: 0, flagged: false }, iron_output_temp: { value: 1020, flagged: false },
      oxygen_enrichment: { value: 0, flagged: false }, burden_weight: { value: 0, flagged: false },
    },
  },
];

// Site-level aggregates shown in the per-machine-type KPI blocks (IA §6.1) — these summarize
// across the whole site's devices of that type, not any single device.
const KPI_BLOCKS_BY_TYPE = {
  tea_withering: [
    { label: 'Batches Completed Today', value: '7' },
    { label: 'Batch Quality Score (avg.)', value: '91.4' },
  ],
  blast_furnace: [
    { label: 'Fuel Efficiency (avg.)', value: '87.2%' },
    { label: 'Active Smelting Cycles', value: '1' },
  ],
};

const ALARMS = [
  { id: 'ALM-1042', deviceId: 'tw-003', metricId: 'burner_temp', message: 'Burner temperature exceeded safe maximum (124.6°C > 120°C)', severity: 'critical', status: 'open', time: '4 min ago', minsAgo: 4 },
  { id: 'ALM-1041', deviceId: 'tw-003', metricId: 'outlet_air_temp', message: 'Outlet air temperature elevated (69.4°C)', severity: 'warning', status: 'open', time: '6 min ago', minsAgo: 6 },
  { id: 'ALM-1040', deviceId: 'tw-002', metricId: 'fan_speed', message: 'Fan speed approaching upper limit (1380 rpm)', severity: 'warning', status: 'open', time: '22 min ago', minsAgo: 22 },
  { id: 'ALM-1039', deviceId: 'bf-002', metricId: null, message: 'Blast Furnace Unit 2 idling — reduced throughput', severity: 'warning', status: 'acknowledged', time: '2 hr ago', minsAgo: 120 },
  { id: 'ALM-1038', deviceId: 'bf-001', metricId: 'oxygen_enrichment', message: 'Oxygen enrichment nearing target ceiling (21.8% of 22% nominal)', severity: 'info', status: 'open', time: '40 min ago', minsAgo: 40 },
  { id: 'ALM-1037', deviceId: 'tw-001', metricId: 'loadcell_1', message: 'Load cell reading briefly spiked, self-recovered', severity: 'info', status: 'resolved', time: '1 day ago', minsAgo: 1440 },
];

const STATUS_META = {
  running: { label: 'Running', color: 'emerald' },
  warning: { label: 'Warning', color: 'amber' },
  alarm: { label: 'Alarm', color: 'red' },
  idle: { label: 'Idle', color: 'slate' },
};
const SEVERITY_META = {
  critical: { label: 'Critical', color: 'red' },
  warning: { label: 'Warning', color: 'amber' },
  info: { label: 'Info', color: 'sky' },
};
const ALARM_STATUS_META = {
  open: { label: 'Open', color: 'red' },
  acknowledged: { label: 'Acknowledged', color: 'amber' },
  resolved: { label: 'Resolved', color: 'slate' },
};

const NOTICES = [
  { id: 'N-1', message: 'Scheduled maintenance window — Sunday 02:00–04:00 IST, all devices.', time: '5 hr ago' },
  { id: 'N-2', message: 'Alarm rule thresholds reviewed and reconfirmed for this site.', time: '2 days ago' },
];

function getClient(id) { return CLIENTS.find(c => c.id === id); }
function getSite(id) { return SITES.find(s => s.id === id); }
function getDevice(id) { return DEVICES.find(d => d.id === id); }
function getSitesByClient(clientId) { return SITES.filter(s => s.clientId === clientId); }
function getDevicesBySite(siteId) { return DEVICES.filter(d => d.siteId === siteId); }
function typesPresentAtSite(siteId) {
  const types = new Set(getDevicesBySite(siteId).map(d => d.machineType));
  return Array.from(types);
}
function metricDef(machineType, metricId) { return METRICS_BY_TYPE[machineType].find(m => m.id === metricId); }

function alarmsForDevice(deviceId) { return ALARMS.filter(a => a.deviceId === deviceId); }
function alarmsForSite(siteId) {
  const ids = getDevicesBySite(siteId).map(d => d.id);
  return ALARMS.filter(a => ids.includes(a.deviceId));
}
function openCount(alarms) { return alarms.filter(a => a.status === 'open').length; }
function sortAlarms(alarms) { return [...alarms].sort((a, b) => a.minsAgo - b.minsAgo); }
function avgUptime(devices) {
  if (!devices.length) return 0;
  return Math.round((devices.reduce((s, d) => s + d.uptimePct, 0) / devices.length) * 10) / 10;
}

// UI-level caution band, distinct from backend "flagged" (strict min/max violation, see
// CLAUDE.md Key Conventions). flagged -> critical; near the outer 15%/5% of the metric's
// range -> warning.
function metricSeverity(def, entry) {
  if (entry.flagged) return 'critical';
  const range = def.max - def.min;
  const warnHigh = def.min + range * 0.85;
  const warnLow = def.min + range * 0.05;
  if (entry.value >= warnHigh || entry.value <= warnLow) return 'warning';
  return 'normal';
}

function hashStr(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
  return Math.abs(h) || 1;
}
function seededRandom(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return function () {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

// Bounded random walk around `def.nominal`, same shape as MachineDataGenerator on the backend.
function generateSeries(def, deviceId, points = 60, stepMinutes = 1) {
  const rand = seededRandom(hashStr(deviceId + def.id + points + stepMinutes));
  let v = def.nominal;
  const now = Date.now();
  const out = [];
  for (let i = points - 1; i >= 0; i--) {
    v += (rand() - 0.5) * 2 * def.variance;
    v = Math.min(def.max, Math.max(def.min, v));
    out.push({ t: now - i * stepMinutes * 60000, v: Math.round(v * 100) / 100 });
  }
  return out;
}

// Batch-relative series (x = minutes since batch start, not wall-clock) for the batch
// comparison tool (IA §08/§12) — aligning runs by elapsed time is the whole point, since two
// batches started hours apart aren't comparable on a wall-clock axis.
function generateBatchRelativeSeries(def, deviceId, durationMin, runId, points = 40) {
  const rand = seededRandom(hashStr(deviceId + def.id + runId));
  let v = def.nominal;
  const step = durationMin / points;
  const out = [];
  for (let i = 0; i <= points; i++) {
    v += (rand() - 0.5) * 2 * def.variance;
    v = Math.min(def.max, Math.max(def.min, v));
    out.push({ x: Math.round(i * step), v: Math.round(v * 100) / 100 });
  }
  return out;
}

// Zoom-aware resolution ladder per IA doc: raw -> 5-min -> hourly -> daily.
const RESOLUTION_PRESETS = {
  RAW: { label: 'Raw', rangeLabel: 'Last 6 Hours', points: 360, stepMinutes: 1 },
  FIVE_MIN: { label: '5-min', rangeLabel: 'Last 2 Days', points: 576, stepMinutes: 5 },
  HOURLY: { label: 'Hourly', rangeLabel: 'Last 30 Days', points: 720, stepMinutes: 60 },
  DAILY: { label: 'Daily', rangeLabel: 'Last 6 Months', points: 180, stepMinutes: 1440 },
};

// Process runs — shape differs by machine type (IA §8/§9): Tea Withering carries
// recipe/quality fields, Blast Furnace "smelting cycles" carry iron output instead.
function generateRuns(device, count = 3) {
  const rand = seededRandom(hashStr(device.id + 'runs'));
  const startLabels = ['Today, 05:10', 'Yesterday, 04:45', '2 days ago, 05:20', '3 days ago, 05:05'];
  const runs = [];
  for (let i = 0; i < count; i++) {
    const base = {
      id: `${device.machineType === 'tea_withering' ? 'B' : 'C'}-${device.id.toUpperCase()}-${1042 - i}`,
      deviceId: device.id,
      machineType: device.machineType,
      operator: OPERATORS[(hashStr(device.id) + i) % OPERATORS.length],
      start: startLabels[i] || `${i + 1} days ago`,
      durationMin: Math.round(760 + rand() * 160),
      status: i === 0 ? 'in-progress' : 'completed',
    };
    if (device.machineType === 'tea_withering') {
      base.recipe = RECIPE_TEMPLATE.name;
      base.qualityScore = Math.round((88 + rand() * 10) * 10) / 10;
      base.leafKg = Math.round(380 + rand() * 80);
    } else {
      base.ironOutputKg = Math.round(2800 + rand() * 600);
    }
    runs.push(base);
  }
  return runs;
}
