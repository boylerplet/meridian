// Device Dashboard — shared shell (IA §07) + machine-type variant (§08 Tea Withering / §09
// Blast Furnace). An individual device always belongs to exactly one type, so no mixed-type
// handling is needed here (that's a Site-level concern only).

let currentDeviceId = null;
let selectedMetrics = [];
let currentResolutionKey = 'RAW';

function pseudo(device, suffix, min, max) {
  const v = seededRandom(hashStr(device.id + suffix))();
  return Math.round((min + v * (max - min)) * 10) / 10;
}

function renderDevicePage() {
  currentDeviceId = new URLSearchParams(location.search).get('device') || DEVICES[0].id;
  const device = getDevice(currentDeviceId);
  const site = getSite(device.siteId);
  const isTea = device.machineType === 'tea_withering';
  const isOffline = device.status === 'idle';
  selectedMetrics = PRIMARY_METRICS_BY_TYPE[device.machineType].slice();

  const deviceAlarms = sortAlarms(alarmsForDevice(device.id));
  const openDeviceAlarms = deviceAlarms.filter(a => a.status === 'open');

  const bannerCritical = openDeviceAlarms.length && openDeviceAlarms[0].severity === 'critical';
  const activeAlarmBanner = openDeviceAlarms.length ? `
    <div class="rounded-2xl p-5 mb-8 flex items-start gap-3 ${bannerCritical ? 'bg-red-500/10' : 'bg-amber-500/10'}">
      ${severityBadge(openDeviceAlarms[0].severity)}
      <div class="text-sm font-medium text-ink-2">${openDeviceAlarms[0].message}${openDeviceAlarms.length > 1 ? ` <span class="text-ink-3">(+${openDeviceAlarms.length - 1} more active)</span>` : ''}</div>
    </div>` : '';

  const metricChips = METRICS_BY_TYPE[device.machineType].map(m =>
    `<button data-metric="${m.id}" class="metric-chip px-4 py-2 text-xs font-semibold rounded-full transition ${selectedMetrics.includes(m.id) ? 'bg-sky-500 text-white' : 'bg-surface-3 text-ink-2 hover:bg-surface-3/70'}">${m.label}</button>`
  ).join('');

  const resolutionBtns = Object.keys(RESOLUTION_PRESETS).map(key =>
    `<button data-resolution="${key}" class="resolution-btn px-3.5 py-2 text-xs font-semibold rounded-lg transition ${key === currentResolutionKey ? 'bg-sky-500 text-white' : 'text-ink-2 hover:bg-surface-3'}">${RESOLUTION_PRESETS[key].label}</button>`
  ).join('');

  let typeKpiHtml = '';
  let typeSectionsHtml = '';

  if (isTea) {
    const duration = device.current.withering_duration.value;
    const batchActive = duration > 0;
    const qualityScore = pseudo(device, 'quality', 85, 97);
    const energyKwh = pseudo(device, 'energy', 220, 410);

    typeKpiHtml = `
      ${kpiCard('Batch Quality Score', qualityScore, { accent: 'emerald' })}
      ${kpiCard('Energy Consumption (this batch)', energyKwh + ' kWh')}
      ${kpiCard('Batch Duration vs Target', `${duration} / ${RECIPE_TEMPLATE.targetDurationMin} min`)}
    `;

    const runs = generateRuns(device, 3);
    typeSectionsHtml = `
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-14">
        ${card(`
          <div class="p-8">
            <div class="text-xs font-semibold text-ink-3 uppercase tracking-wide mb-3">Batch Status</div>
            <div class="text-lg font-bold ${batchActive ? 'text-emerald-400' : 'text-ink-3'} mb-4">${batchActive ? 'Batch Active' : 'Idle'}</div>
            ${batchActive ? `
              <dl class="text-sm space-y-2.5">
                <div class="flex justify-between"><dt class="font-medium text-ink-3">Recipe</dt><dd class="text-ink-1 font-semibold">${RECIPE_TEMPLATE.name}</dd></div>
                <div class="flex justify-between"><dt class="font-medium text-ink-3">Elapsed</dt><dd class="text-ink-1 font-semibold">${duration} min</dd></div>
                <div class="flex justify-between"><dt class="font-medium text-ink-3">Expected Completion</dt><dd class="text-ink-1 font-semibold">${RECIPE_TEMPLATE.targetDurationMin} min</dd></div>
                <div class="flex justify-between"><dt class="font-medium text-ink-3">Started By</dt><dd class="text-ink-1 font-semibold">${device.operator}</dd></div>
              </dl>` : ''}
          </div>
        `)}
        ${card(`
          <div class="p-8">
            <div class="text-xs font-semibold text-ink-3 uppercase tracking-wide mb-3">Recipe Info</div>
            <div class="text-lg font-bold text-ink-1 mb-4">${RECIPE_TEMPLATE.name}</div>
            <dl class="text-sm space-y-2.5">
              <div class="flex justify-between"><dt class="font-medium text-ink-3">Target Duration</dt><dd class="text-ink-1 font-semibold">${RECIPE_TEMPLATE.targetDurationMin} min</dd></div>
              <div class="flex justify-between"><dt class="font-medium text-ink-3">Target Humidity</dt><dd class="text-ink-1 font-semibold">${RECIPE_TEMPLATE.targetHumidity}%</dd></div>
              <div class="flex justify-between"><dt class="font-medium text-ink-3">Target Burner Temp</dt><dd class="text-ink-1 font-semibold">${RECIPE_TEMPLATE.targetBurnerTemp}°C</dd></div>
            </dl>
          </div>
        `)}
      </div>

      <div class="mb-14">
        <div class="flex items-center justify-between mb-6">
          ${sectionHeader('Process Runs', 'This device')}
          <a href="process-runs.html?device=${device.id}&compare=1" class="text-sm font-semibold text-sky-400 hover:text-sky-300 transition">Compare Batches &rarr;</a>
        </div>
        ${card(tableShell(['Batch', 'Device', 'Recipe', 'Operator', 'Start', 'Duration', 'Quality', 'Status'], runs.map(r => runRow(r))))}
      </div>
    `;
  } else {
    const uptime = device.uptimePct;
    const fuelEfficiency = pseudo(device, 'fuel-eff', 78, 94);
    const cyclesToday = isOffline ? 0 : Math.round(pseudo(device, 'cycles', 2, 5));
    const cycleElapsed = isOffline ? 0 : Math.round(pseudo(device, 'elapsed', 40, 260));

    typeKpiHtml = `
      ${kpiCard('Uptime', uptime + '%', { accent: 'emerald' })}
      ${kpiCard('Fuel Efficiency', fuelEfficiency + '%')}
      ${kpiCard('Cycles Completed Today', cyclesToday)}
    `;

    const runs = generateRuns(device, 3);
    typeSectionsHtml = `
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-14">
        ${card(`<div class="p-8">${sectionHeader('Multi-Zone Temperature')}<div id="chart-zones" style="height:240px"></div></div>`)}
        ${card(`<div class="p-8">${sectionHeader('Fuel Flow')}<div id="chart-fuel" style="height:240px"></div></div>`)}
      </div>

      <div class="mb-14">
        ${card(`
          <div class="p-8">
            <div class="text-xs font-semibold text-ink-3 uppercase tracking-wide mb-3">Cycle Status</div>
            <div class="text-lg font-bold ${isOffline ? 'text-ink-3' : 'text-emerald-400'} mb-4">${isOffline ? 'Cycle Idle' : 'Cycle Active'}</div>
            <dl class="text-sm space-y-2.5 max-w-sm">
              <div class="flex justify-between"><dt class="font-medium text-ink-3">Elapsed</dt><dd class="text-ink-1 font-semibold">${cycleElapsed} min</dd></div>
              <div class="flex justify-between"><dt class="font-medium text-ink-3">Cycles Today</dt><dd class="text-ink-1 font-semibold">${cyclesToday}</dd></div>
            </dl>
          </div>
        `)}
      </div>

      <div class="mb-14">
        ${sectionHeader('Process Runs (Smelting Cycles)', 'This device — no recipe/quality-score fields for Blast Furnace')}
        ${card(tableShell(['Cycle', 'Device', 'Type', 'Operator', 'Start', 'Duration', 'Iron Output', 'Status'], runs.map(r => runRow(r))))}
      </div>
    `;
  }

  const main = document.getElementById('content-inner');
  main.innerHTML = `
    <div class="flex flex-wrap items-center justify-between gap-4 mb-6">
      <div>
        <div class="flex items-center gap-3">
          <h1 class="text-2xl font-bold text-ink-1 tracking-tight">${device.name}</h1>
          ${statusBadge(device.status)}
        </div>
        <p class="text-sm font-medium text-ink-3 mt-2">${typeBadge(device.machineType)} &middot; ${site.name} &middot; last seen ${device.lastSeen}</p>
      </div>
      <div class="flex gap-6 text-sm">
        <div class="text-right"><div class="text-ink-3 text-xs font-semibold uppercase tracking-wide">Uptime</div><div class="font-bold text-ink-1 text-lg mt-1">${device.uptimePct}%</div></div>
        <div class="text-right"><div class="text-ink-3 text-xs font-semibold uppercase tracking-wide">Device ID</div><div class="font-mono text-xs text-ink-2 mt-2">${device.id}</div></div>
      </div>
    </div>

    ${activeAlarmBanner}

    <div class="mb-14">
      ${sectionHeader('Key Metrics')}
      <div class="grid grid-cols-2 md:grid-cols-3 gap-6">${typeKpiHtml}</div>
    </div>

    ${typeSectionsHtml}

    <div class="mb-14">
      ${card(`
        <div class="p-8">
          <div class="flex flex-wrap items-center justify-between gap-4 mb-5">
            <div>
              <h2 class="text-lg font-bold text-ink-1">Time-series</h2>
              <p class="text-sm font-medium text-ink-3 mt-1">Select metrics to chart &middot; zoom-aware resolution</p>
            </div>
            <div class="flex items-center gap-3">
              <div class="flex bg-surface-3 rounded-xl p-1.5" id="resolution-toggle">${resolutionBtns}</div>
              <button id="device-export-btn" class="flex items-center gap-1.5 bg-surface-3 hover:bg-surface-3/70 transition rounded-xl px-4 py-2.5 text-xs font-semibold text-ink-2 hover:text-ink-1">
                <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" stroke-linejoin="round" d="M12 3v12m0 0l-4-4m4 4l4-4M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2"/></svg>
                Export CSV
              </button>
            </div>
          </div>
          <div class="flex flex-wrap gap-2.5 mb-6" id="metric-chip-row">${metricChips}</div>
          <div id="chart-stack" class="space-y-6"></div>
        </div>
      `)}
    </div>

    <div class="mb-14">
      ${sectionHeader('Alarm History', 'Full history for this device')}
      ${card(tableShell(['Severity', 'Device', 'Message', 'Time', 'Status'], deviceAlarms.map(a => alarmRow(a)), 'No alarms recorded for this device'))}
    </div>

    <div>
      ${sectionHeader('Device Info')}
      ${card(`
        <div class="p-8 grid grid-cols-2 md:grid-cols-4 gap-6 text-sm">
          <div><div class="text-xs font-semibold text-ink-3 uppercase tracking-wide">Device ID</div><div class="font-mono text-xs text-ink-1 mt-2">${device.id}</div></div>
          <div><div class="text-xs font-semibold text-ink-3 uppercase tracking-wide">Site</div><div class="text-ink-1 font-medium mt-2">${site.name}</div></div>
          <div><div class="text-xs font-semibold text-ink-3 uppercase tracking-wide">Commissioned</div><div class="text-ink-1 font-medium mt-2">${device.commissioned}</div></div>
          <div><div class="text-xs font-semibold text-ink-3 uppercase tracking-wide">Last Maintenance</div><div class="text-ink-1 font-medium mt-2">${device.lastMaintenance}</div></div>
        </div>
      `)}
    </div>
  `;

  if (!isTea) {
    const zoneDefs = ['zone1_temp', 'zone2_temp', 'zone3_temp'].map(id => metricDef('blast_furnace', id));
    const preset = RESOLUTION_PRESETS.RAW;
    const palette = ['#FF7B7B', '#FFC24E', '#6396FF'];
    const zoneSeries = zoneDefs.map((def, i) => ({ name: def.label, color: palette[i], data: generateSeries(def, device.id, preset.points, preset.stepMinutes) }));
    multiLineChart('chart-zones', zoneSeries, { unit: '°C' });

    const fuelDef = metricDef('blast_furnace', 'fuel_flow');
    lineChart('chart-fuel', generateSeries(fuelDef, device.id, preset.points, preset.stepMinutes), { color: '#5FDBA0', unit: fuelDef.unit });
  }

  renderMetricStack(device);

  document.querySelectorAll('.metric-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      const id = chip.dataset.metric;
      if (selectedMetrics.includes(id)) {
        selectedMetrics = selectedMetrics.filter(m => m !== id);
        chip.className = chip.className.replace('bg-sky-500 text-white', 'bg-surface-3 text-ink-2 hover:bg-surface-3/70');
      } else {
        selectedMetrics.push(id);
        chip.className = chip.className.replace('bg-surface-3 text-ink-2 hover:bg-surface-3/70', 'bg-sky-500 text-white');
      }
      renderMetricStack(device);
    });
  });
  document.querySelectorAll('.resolution-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      currentResolutionKey = btn.dataset.resolution;
      document.querySelectorAll('.resolution-btn').forEach(b => b.className = 'resolution-btn px-3.5 py-2 text-xs font-semibold rounded-lg transition text-ink-2 hover:bg-surface-3');
      btn.className = 'resolution-btn px-3.5 py-2 text-xs font-semibold rounded-lg transition bg-sky-500 text-white';
      renderMetricStack(device);
    });
  });
  document.getElementById('device-export-btn').addEventListener('click', () => exportDeviceCsv(device));
}

function renderMetricStack(device) {
  const stack = document.getElementById('chart-stack');
  if (!selectedMetrics.length) {
    stack.innerHTML = `<div class="text-sm font-medium text-ink-3 py-8 text-center">Select at least one metric above.</div>`;
    return;
  }
  const preset = RESOLUTION_PRESETS[currentResolutionKey];
  stack.innerHTML = selectedMetrics.map(id => {
    const def = metricDef(device.machineType, id);
    return `<div>
      <div class="text-xs font-semibold text-ink-2 mb-2">${def.label} <span class="text-ink-3 font-medium">(${preset.rangeLabel}, ${preset.label})</span></div>
      <div id="metric-chart-${id}" style="height:140px"></div>
    </div>`;
  }).join('');
  selectedMetrics.forEach(id => {
    const def = metricDef(device.machineType, id);
    const sev = device.status === 'idle' ? 'offline' : metricSeverity(def, device.current[id]);
    lineChart(`metric-chart-${id}`, generateSeries(def, device.id, preset.points, preset.stepMinutes), { color: severityColor(sev), unit: def.unit });
  });
}

function exportDeviceCsv(device) {
  const preset = RESOLUTION_PRESETS[currentResolutionKey];
  const metrics = selectedMetrics.length ? selectedMetrics : PRIMARY_METRICS_BY_TYPE[device.machineType];
  const seriesByMetric = metrics.map(id => generateSeries(metricDef(device.machineType, id), device.id, preset.points, preset.stepMinutes));
  const rows = [['timestamp', ...metrics]];
  for (let i = 0; i < preset.points; i++) {
    rows.push([new Date(seriesByMetric[0][i].t).toISOString(), ...seriesByMetric.map(s => s[i].v)]);
  }
  downloadCsv(`${device.id}-${currentResolutionKey.toLowerCase()}.csv`, rows);
}
