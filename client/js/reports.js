// Reports page (IA §13) — V1 scope is deliberately narrow: one device, one date, full raw
// (not aggregated) day of telemetry as CSV. Not the Reports Engine (separate backend
// data-science component, custom aggregated reports per org, out of scope for this page).

const recentExports = [];

function yesterdayLabel() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return d.toISOString().slice(0, 10);
}

function renderReportsPage() {
  const site = SITES[0];
  const devices = getDevicesBySite(site.id);

  const main = document.getElementById('content-inner');
  main.innerHTML = `
    <div class="mb-10">
      <h1 class="text-2xl font-bold text-ink-1 tracking-tight">Reports</h1>
      <p class="text-sm font-medium text-ink-3 mt-2">Full raw day of telemetry for a single device</p>
    </div>

    ${card(`
      <div class="p-8 max-w-lg">
        <label class="block text-sm font-semibold text-ink-2 mb-2">Device</label>
        <select id="report-device-select" class="w-full bg-surface-3 rounded-2xl px-4 py-3 text-sm font-medium text-ink-1 mb-5 outline-none ring-2 ring-transparent focus:ring-sky-500 transition">
          ${devices.map(d => `<option value="${d.id}">${d.name} (${TYPE_META[d.machineType].label})</option>`).join('')}
        </select>

        <label class="block text-sm font-semibold text-ink-2 mb-2">Date</label>
        <input type="date" id="report-date-input" value="${yesterdayLabel()}" class="w-full bg-surface-3 rounded-2xl px-4 py-3 text-sm font-medium text-ink-1 mb-6 outline-none ring-2 ring-transparent focus:ring-sky-500 transition" />

        <button id="report-download-btn" class="w-full text-white text-sm font-bold rounded-2xl py-3.5 transition hover:opacity-90" style="background:#6396FF">Download CSV</button>
        <p class="text-xs font-medium text-ink-3 mt-4 leading-relaxed">Every channel, base (not aggregated) data for the selected date. Recorded to the audit log.</p>
      </div>
    `, 'mb-14')}

    <div>
      ${sectionHeader('Recent Exports', 'This session only — full history lives in the Admin Panel audit log')}
      <div id="exports-list">${renderExportsList()}</div>
    </div>
  `;

  document.getElementById('report-download-btn').addEventListener('click', () => {
    const deviceId = document.getElementById('report-device-select').value;
    const date = document.getElementById('report-date-input').value;
    downloadDeviceDayCsv(getDevice(deviceId), date);
  });
}

function renderExportsList() {
  if (!recentExports.length) {
    return card(`<div class="p-8 text-sm font-medium text-ink-3 text-center">No exports yet this session.</div>`);
  }
  const rows = recentExports.map(e => `<tr>
    <td class="py-4 px-5 pl-7 text-ink-1 font-semibold">${e.device}</td>
    <td class="py-4 px-5 text-ink-2">${e.date}</td>
    <td class="py-4 px-5 text-ink-3">${e.rows} rows</td>
    <td class="py-4 px-5 pr-7 text-ink-3 whitespace-nowrap">${e.time}</td>
  </tr>`);
  return card(tableShell(['Device', 'Date', 'Size', 'Exported'], rows));
}

function downloadDeviceDayCsv(device, dateLabel) {
  const metrics = METRICS_BY_TYPE[device.machineType];
  const points = 1440; // one full raw day at 1-minute resolution
  const seriesByMetric = metrics.map(def => generateSeries(def, device.id, points, 1));
  const rows = [['timestamp', ...metrics.map(m => `${m.id}_${m.unit}`)]];
  for (let i = 0; i < points; i++) {
    const ts = `${dateLabel}T${String(Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}:00`;
    rows.push([ts, ...seriesByMetric.map(s => s[i].v)]);
  }
  downloadCsv(`${device.id}-${dateLabel}.csv`, rows);

  recentExports.unshift({ device: device.name, date: dateLabel, rows: points, time: 'just now' });
  document.getElementById('exports-list').innerHTML = renderExportsList();
}
