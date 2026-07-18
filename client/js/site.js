function renderSitePage() {
  const site = SITES[0];
  const devices = getDevicesBySite(site.id);
  const types = typesPresentAtSite(site.id);
  const alarms = alarmsForSite(site.id);

  const deviceCount = devices.length;
  const devicesOnline = devices.filter(d => d.status !== 'idle').length;
  const openAlarmCount = openCount(alarms);
  const siteUptime = avgUptime(devices);

  const typeBadges = types.map(t => typeBadge(t)).join(' ');

  const kpiBlocks = types.map(t => {
    const cards = KPI_BLOCKS_BY_TYPE[t].map(k => kpiCard(k.label, k.value)).join('');
    return `<div class="mb-6">
      <div class="text-sm font-bold text-ink-2 mb-3">${TYPE_META[t].label}</div>
      <div class="grid grid-cols-2 md:grid-cols-4 gap-6">${cards}</div>
    </div>`;
  }).join('');

  const chips = ['all', ...types].map(t =>
    filterChip(t === 'all' ? 'All' : TYPE_META[t].label, t, t === 'all')
  ).join('');

  const deviceCards = devices.map(d => `
    <a href="device.html?device=${d.id}" class="device-card block bg-surface-2 rounded-3xl shadow-panel p-7 hover:shadow-panel-hover transition" data-type="${d.machineType}">
      <div class="flex items-start justify-between mb-6">
        <div class="space-y-2">
          <div class="font-bold text-ink-1">${d.name}</div>
          ${typeBadge(d.machineType)}
        </div>
        ${statusBadge(d.status)}
      </div>
      <div class="grid grid-cols-3 gap-4 mb-6">${deviceCardSnapshot(d)}</div>
      <div class="flex items-center justify-between text-xs font-medium text-ink-3">
        <span>Uptime ${d.uptimePct}%</span>
        <span>Last seen ${d.lastSeen}</span>
      </div>
    </a>`).join('');

  const alarmRows = sortAlarms(alarms).slice(0, 6).map(a => alarmRow(a, { showType: true }));

  const batchOrientedDevices = devices.filter(d => TYPE_META[d.machineType].category === 'batch');
  const recentRuns = batchOrientedDevices.flatMap(d => generateRuns(d, 1));
  const runRows = recentRuns.map(r => runRow(r));
  const showProcessRunsPanel = batchOrientedDevices.length > 0;
  const showMaintenancePanel = devices.some(d => TYPE_META[d.machineType].category === 'continuous');

  const typeTabs = types.map((t, i) =>
    `<button data-trend-type="${t}" class="trend-type-btn px-4 py-2 text-xs font-semibold rounded-lg transition ${i === 0 ? 'bg-sky-500 text-white' : 'text-ink-2 hover:bg-surface-3'}">${TYPE_META[t].label}</button>`
  ).join('');

  const main = document.getElementById('content-inner');
  main.innerHTML = `
    <div class="flex flex-wrap items-start justify-between gap-4 mb-10">
      <div>
        <div class="flex items-center gap-3 flex-wrap">
          <h1 class="text-2xl font-bold text-ink-1 tracking-tight">${site.name}</h1>
          ${typeBadges}
        </div>
        <p class="text-sm font-medium text-ink-3 mt-2">${site.location} &middot; Commissioned ${site.commissioned}</p>
      </div>
      <button id="site-export-btn" class="flex items-center gap-2 bg-surface-2 hover:bg-surface-3 transition rounded-2xl px-5 py-3 text-sm font-semibold text-ink-2 hover:text-ink-1">
        <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" stroke-linejoin="round" d="M12 3v12m0 0l-4-4m4 4l4-4M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2"/></svg>
        Export Site Snapshot (CSV)
      </button>
    </div>

    <div class="grid grid-cols-2 md:grid-cols-4 gap-6 mb-14">
      ${kpiCard('Devices', deviceCount)}
      ${kpiCard('Devices Online', devicesOnline)}
      ${kpiCard('Active Alarms', openAlarmCount, { accent: openAlarmCount ? 'red' : 'emerald' })}
      ${kpiCard('Site Uptime', siteUptime + '%', { accent: 'emerald' })}
    </div>

    <div class="mb-14">
      ${sectionHeader('Per-Machine-Type KPIs', 'One block per machine type present at this site')}
      ${kpiBlocks}
    </div>

    <div class="mb-14">
      ${sectionHeader('Devices', 'Grouped by machine type — filter to a single type or view all')}
      <div class="flex items-center gap-2.5 mb-6" id="device-filter-chips">${chips}</div>
      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6" id="device-grid">${deviceCards}</div>
    </div>

    <div class="mb-14">
      ${card(`
        <div class="p-8">
          <div class="flex flex-wrap items-center justify-between gap-4 mb-6">
            <div>
              <h2 class="text-lg font-bold text-ink-1">Site Trend</h2>
              <p class="text-sm font-medium text-ink-3 mt-1">Metrics from different machine types are never overlaid on the same chart</p>
            </div>
            <div class="flex items-center gap-3">
              <select id="trend-metric-select" class="text-sm font-medium bg-surface-3 rounded-xl px-4 py-2.5 text-ink-2 outline-none ring-2 ring-transparent focus:ring-sky-500 transition"></select>
              <div class="flex bg-surface-3 rounded-xl p-1.5" id="trend-type-toggle">${typeTabs}</div>
            </div>
          </div>
          <div id="chart-site-trend" style="height:280px"></div>
        </div>
      `)}
    </div>

    ${showProcessRunsPanel ? `
    <div class="mb-14">
      <div class="flex items-center justify-between mb-6">
        ${sectionHeader('Process Runs')}
        <a href="process-runs.html" class="text-sm font-semibold text-sky-400 hover:text-sky-300 transition">View all &rarr;</a>
      </div>
      ${card(tableShell(['Batch/Cycle', 'Device', 'Recipe/Type', 'Operator', 'Start', 'Duration', 'Quality/Output', 'Status'], runRows))}
    </div>` : ''}

    ${showMaintenancePanel ? `
    <div class="mb-14">
      ${sectionHeader('Maintenance Windows', 'Calibration/maintenance log for continuous-monitoring devices')}
      ${card(`<div class="p-8 text-sm font-medium text-ink-3">No continuous-monitoring devices at this site yet.</div>`)}
    </div>` : ''}

    <div>
      <div class="flex items-center justify-between mb-6">
        ${sectionHeader('Alarms')}
        <a href="alarms.html" class="text-sm font-semibold text-sky-400 hover:text-sky-300 transition">View all &rarr;</a>
      </div>
      ${card(tableShell(['Severity', 'Device', 'Message', 'Time', 'Status'], alarmRows))}
    </div>
  `;

  let currentTrendType = types[0];
  function populateMetricSelect() {
    const select = document.getElementById('trend-metric-select');
    select.innerHTML = METRICS_BY_TYPE[currentTrendType].map(m => `<option value="${m.id}">${m.label}</option>`).join('');
  }
  function renderTrend() {
    const typeDevices = devices.filter(d => d.machineType === currentTrendType);
    const metricId = document.getElementById('trend-metric-select').value || PRIMARY_METRICS_BY_TYPE[currentTrendType][0];
    const def = metricDef(currentTrendType, metricId);
    const preset = RESOLUTION_PRESETS.RAW;
    const palette = ['#6396FF', '#5FDBA0', '#FFC24E', '#C4A8FF', '#FF7B7B'];
    const seriesList = typeDevices.map((d, i) => ({ name: d.name, color: palette[i % palette.length], data: generateSeries(def, d.id, preset.points, preset.stepMinutes) }));
    multiLineChart('chart-site-trend', seriesList, { unit: def.unit });
  }
  populateMetricSelect();
  renderTrend();
  document.getElementById('trend-metric-select').addEventListener('change', renderTrend);
  document.querySelectorAll('.trend-type-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      currentTrendType = btn.dataset.trendType;
      document.querySelectorAll('.trend-type-btn').forEach(b => b.className = 'trend-type-btn px-4 py-2 text-xs font-semibold rounded-lg transition text-ink-2 hover:bg-surface-3');
      btn.className = 'trend-type-btn px-4 py-2 text-xs font-semibold rounded-lg transition bg-sky-500 text-white';
      populateMetricSelect();
      renderTrend();
    });
  });

  document.querySelectorAll('.filter-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('.filter-chip').forEach(c => c.className = c.className.replace('bg-sky-500 text-white', 'bg-surface-2 text-ink-2 hover:bg-surface-3'));
      chip.className = chip.className.replace('bg-surface-2 text-ink-2 hover:bg-surface-3', 'bg-sky-500 text-white');
      const val = chip.dataset.filterValue;
      document.querySelectorAll('.device-card').forEach(dc => {
        dc.style.display = (val === 'all' || dc.dataset.type === val) ? '' : 'none';
      });
    });
  });

  document.getElementById('site-export-btn').addEventListener('click', () => {
    const rows = [['device_id', 'name', 'machine_type', 'status', 'uptime_pct', 'last_seen']];
    devices.forEach(d => rows.push([d.id, d.name, d.machineType, d.status, d.uptimePct, d.lastSeen]));
    downloadCsv(`${site.id}-snapshot.csv`, rows);
  });
}
