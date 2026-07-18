// Standalone Process Runs / Batch Comparison page (IA §12). Lists only batch-oriented
// devices — continuous-monitoring devices are excluded outright (none exist at this site yet
// anyway). Comparison tool overlays 2+ runs on a batch-relative time axis.

let selectedRunIds = [];

function getBatchOrientedDevices() {
  return getDevicesBySite(SITES[0].id).filter(d => TYPE_META[d.machineType].category === 'batch');
}
function getAllRuns() {
  return getBatchOrientedDevices().flatMap(d => generateRuns(d, 3));
}

function renderProcessRunsPage() {
  const site = SITES[0];
  const devices = getBatchOrientedDevices();
  const presetDevice = new URLSearchParams(location.search).get('device');

  const main = document.getElementById('content-inner');
  main.innerHTML = `
    <div class="mb-10">
      <h1 class="text-2xl font-bold text-ink-1 tracking-tight">Process Runs</h1>
      <p class="text-sm font-medium text-ink-3 mt-2">${site.name} — batch-oriented devices only</p>
    </div>

    ${card(`
      <div class="p-6 flex flex-wrap items-center gap-3">
        <select id="filter-run-device" class="text-sm font-medium bg-surface-3 rounded-xl px-4 py-2.5 text-ink-2 outline-none ring-2 ring-transparent focus:ring-sky-500 transition">
          <option value="all">All Devices</option>
          ${devices.map(d => `<option value="${d.id}" ${d.id === presetDevice ? 'selected' : ''}>${d.name}</option>`).join('')}
        </select>
        <span class="text-xs font-medium text-ink-3 ml-auto">Recipe / date-range filters not wired in this mock</span>
      </div>
    `, 'mb-8')}

    <div id="runs-table-slot" class="mb-14"></div>

    <div>
      ${sectionHeader('Batch Comparison', 'Select 2+ runs of the same machine type to overlay on a batch-relative time axis')}
      <div id="compare-controls" class="flex items-center gap-4 mb-6">
        <button id="compare-btn" class="text-white text-sm font-bold rounded-xl px-5 py-2.5 transition hover:opacity-90" style="background:#6396FF">Compare Selected</button>
        <span id="compare-hint" class="text-sm font-medium text-ink-3">Select at least 2 runs from the table above (same machine type)</span>
      </div>
      <div id="compare-chart-slot"></div>
    </div>
  `;

  document.getElementById('filter-run-device').addEventListener('change', renderRunsTable);
  document.getElementById('compare-btn').addEventListener('click', renderComparison);

  renderRunsTable();
}

function renderRunsTable() {
  const filterDevice = document.getElementById('filter-run-device').value;
  let runs = getAllRuns();
  if (filterDevice !== 'all') runs = runs.filter(r => r.deviceId === filterDevice);

  const rows = runs.map(r => runRow(r, { comparable: true }));
  document.getElementById('runs-table-slot').innerHTML = card(tableShell(
    ['', 'Batch/Cycle', 'Device', 'Recipe/Type', 'Operator', 'Start', 'Duration', 'Quality/Output', 'Status'], rows
  ));

  document.querySelectorAll('.run-compare-check').forEach(cb => {
    cb.checked = selectedRunIds.includes(cb.dataset.runId);
    cb.addEventListener('change', () => {
      if (cb.checked) selectedRunIds.push(cb.dataset.runId);
      else selectedRunIds = selectedRunIds.filter(id => id !== cb.dataset.runId);
    });
  });
}

function renderComparison() {
  const allRuns = getAllRuns();
  const selected = allRuns.filter(r => selectedRunIds.includes(r.id));
  const hint = document.getElementById('compare-hint');
  const slot = document.getElementById('compare-chart-slot');

  if (selected.length < 2) {
    hint.textContent = 'Select at least 2 runs from the table above (same machine type)';
    hint.className = 'text-sm font-medium text-amber-400';
    slot.innerHTML = '';
    return;
  }
  const types = new Set(selected.map(r => r.machineType));
  if (types.size > 1) {
    hint.textContent = 'Selected runs must all be the same machine type — metrics aren’t comparable across types';
    hint.className = 'text-sm font-medium text-red-400';
    slot.innerHTML = '';
    return;
  }
  hint.textContent = `Comparing ${selected.length} runs`;
  hint.className = 'text-sm font-medium text-ink-3';

  const machineType = [...types][0];
  const metricOptions = METRICS_BY_TYPE[machineType].map(m => `<option value="${m.id}">${m.label}</option>`).join('');

  slot.innerHTML = card(`
    <div class="p-8">
      <div class="flex items-center justify-between mb-6">
        <div class="text-sm font-semibold text-ink-2">Metric</div>
        <select id="compare-metric-select" class="text-sm font-medium bg-surface-3 rounded-xl px-4 py-2.5 text-ink-2 outline-none ring-2 ring-transparent focus:ring-sky-500 transition">${metricOptions}</select>
      </div>
      <div id="chart-compare" style="height:300px"></div>
    </div>
  `);

  function draw() {
    const metricId = document.getElementById('compare-metric-select').value || PRIMARY_METRICS_BY_TYPE[machineType][0];
    const def = metricDef(machineType, metricId);
    const palette = ['#6396FF', '#5FDBA0', '#FFC24E', '#C4A8FF', '#FF7B7B'];
    const seriesList = selected.map((r, i) => ({
      name: `${getDevice(r.deviceId).name} — ${r.id}`,
      color: palette[i % palette.length],
      data: generateBatchRelativeSeries(def, r.deviceId, r.durationMin, r.id),
    }));
    batchCompareChart('chart-compare', seriesList, { unit: def.unit });
  }
  document.getElementById('compare-metric-select').addEventListener('change', draw);
  draw();
}
