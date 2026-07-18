// Standalone Alarms page (IA §11) — one template, scope inherited from where it was opened.
// This round everything is Site-scoped (only Site level exists), with an optional device
// pre-filter via ?device=.

let alarmFilters = { severity: 'all', status: 'all', type: 'all', device: 'all' };

function renderAlarmsPage() {
  const site = SITES[0];
  const presetDevice = new URLSearchParams(location.search).get('device');
  if (presetDevice) alarmFilters.device = presetDevice;

  const devices = getDevicesBySite(site.id);
  const types = typesPresentAtSite(site.id);

  const selectClass = 'text-sm font-medium bg-surface-3 rounded-xl px-4 py-2.5 text-ink-2 outline-none ring-2 ring-transparent focus:ring-sky-500 transition';

  const main = document.getElementById('content-inner');
  main.innerHTML = `
    <div class="mb-10">
      <h1 class="text-2xl font-bold text-ink-1 tracking-tight">Alarms</h1>
      <p class="text-sm font-medium text-ink-3 mt-2">${site.name} — all devices</p>
    </div>

    ${card(`
      <div class="p-6 flex flex-wrap items-center gap-3">
        <select id="filter-severity" class="${selectClass}">
          <option value="all">All Severities</option>
          <option value="critical">Critical</option>
          <option value="warning">Warning</option>
          <option value="info">Info</option>
        </select>
        <select id="filter-status" class="${selectClass}">
          <option value="all">All Statuses</option>
          <option value="open">Active</option>
          <option value="acknowledged">Acknowledged</option>
          <option value="resolved">Resolved</option>
        </select>
        ${types.length > 1 ? `
        <select id="filter-type" class="${selectClass}">
          <option value="all">All Machine Types</option>
          ${types.map(t => `<option value="${t}">${TYPE_META[t].label}</option>`).join('')}
        </select>` : ''}
        <select id="filter-device" class="${selectClass}">
          <option value="all">All Devices</option>
          ${devices.map(d => `<option value="${d.id}" ${d.id === alarmFilters.device ? 'selected' : ''}>${d.name}</option>`).join('')}
        </select>
        <span class="text-xs font-medium text-ink-3 ml-auto">Date range filter not wired in this mock — showing full history</span>
      </div>
    `, 'mb-8')}

    <div id="alarms-table-slot"></div>
  `;

  document.getElementById('filter-severity').addEventListener('change', renderAlarmsTable);
  document.getElementById('filter-status').addEventListener('change', renderAlarmsTable);
  const typeSelect = document.getElementById('filter-type');
  if (typeSelect) typeSelect.addEventListener('change', renderAlarmsTable);
  document.getElementById('filter-device').value = alarmFilters.device;
  document.getElementById('filter-device').addEventListener('change', renderAlarmsTable);

  renderAlarmsTable();
}

function renderAlarmsTable() {
  const site = SITES[0];
  alarmFilters.severity = document.getElementById('filter-severity').value;
  alarmFilters.status = document.getElementById('filter-status').value;
  const typeSelect = document.getElementById('filter-type');
  alarmFilters.type = typeSelect ? typeSelect.value : 'all';
  alarmFilters.device = document.getElementById('filter-device').value;

  let alarms = sortAlarms(alarmsForSite(site.id));
  if (alarmFilters.severity !== 'all') alarms = alarms.filter(a => a.severity === alarmFilters.severity);
  if (alarmFilters.status !== 'all') alarms = alarms.filter(a => a.status === alarmFilters.status);
  if (alarmFilters.type !== 'all') alarms = alarms.filter(a => getDevice(a.deviceId).machineType === alarmFilters.type);
  if (alarmFilters.device !== 'all') alarms = alarms.filter(a => a.deviceId === alarmFilters.device);

  const rows = alarms.map(a => alarmRowWithAck(a));
  document.getElementById('alarms-table-slot').innerHTML = card(tableShell(
    ['Severity', 'Device', 'Message', 'Time', 'Status', ''], rows, 'No alarms match these filters'
  ));

  document.querySelectorAll('[data-ack-alarm]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const alarm = ALARMS.find(a => a.id === btn.dataset.ackAlarm);
      alarm.status = 'acknowledged';
      renderAlarmsTable();
    });
  });
  document.querySelectorAll('[data-alarm-row]').forEach(row => {
    row.addEventListener('click', () => openAlarmDetail(row.dataset.alarmRow));
  });
}

function alarmRowWithAck(alarm) {
  const device = getDevice(alarm.deviceId);
  const ackBtn = alarm.status === 'open'
    ? `<button data-ack-alarm="${alarm.id}" class="text-xs font-semibold text-sky-400 hover:text-sky-300 transition">Acknowledge</button>`
    : '';
  return `<tr class="hover:bg-surface-3/60 transition cursor-pointer" data-alarm-row="${alarm.id}">
    <td class="py-4 px-5 pl-7">${severityBadge(alarm.severity)}</td>
    <td class="py-4 px-5"><span class="font-semibold text-ink-1">${device.name}</span><div class="text-xs font-medium text-ink-3 mt-0.5">${TYPE_META[device.machineType].label}</div></td>
    <td class="py-4 px-5 text-ink-2 max-w-md">${alarm.message}</td>
    <td class="py-4 px-5 text-ink-3 whitespace-nowrap">${alarm.time}</td>
    <td class="py-4 px-5">${alarmStatusBadge(alarm.status)}</td>
    <td class="py-4 px-5 pr-7">${ackBtn}</td>
  </tr>`;
}

function openAlarmDetail(alarmId) {
  const alarm = ALARMS.find(a => a.id === alarmId);
  const device = getDevice(alarm.deviceId);
  const def = alarm.metricId ? metricDef(device.machineType, alarm.metricId) : null;
  const snapshot = alarm.metricId ? device.current[alarm.metricId] : null;

  const history = [{ label: 'Raised', time: alarm.time }];
  if (alarm.status === 'acknowledged' || alarm.status === 'resolved') history.push({ label: `Acknowledged by ${CURRENT_USER.name}`, time: 'shortly after' });
  if (alarm.status === 'resolved') history.push({ label: 'Resolved', time: 'since' });

  openModal(`
    <div class="p-6 flex items-center justify-between">
      <div class="flex items-center gap-3">${severityBadge(alarm.severity)}${alarmStatusBadge(alarm.status)}</div>
      <button onclick="closeModal()" class="text-ink-3 hover:text-ink-1 transition text-xl leading-none">&times;</button>
    </div>
    <div class="px-6 pb-6 space-y-6">
      <div>
        <div class="text-xs font-semibold text-ink-3 uppercase tracking-wide mb-1.5">Device</div>
        <div class="text-sm font-semibold text-ink-1">${device.name} (${TYPE_META[device.machineType].label})</div>
      </div>
      <div>
        <div class="text-xs font-semibold text-ink-3 uppercase tracking-wide mb-1.5">Message</div>
        <div class="text-sm font-medium text-ink-2">${alarm.message}</div>
      </div>
      ${def ? `
      <div>
        <div class="text-xs font-semibold text-ink-3 uppercase tracking-wide mb-1.5">Rule Definition</div>
        <div class="text-sm font-medium text-ink-2">Metric <span class="font-mono text-xs bg-surface-2 rounded px-1.5 py-0.5">${def.id}</span> outside safe range (${def.min}–${def.max} ${def.unit}), sustained above threshold.</div>
      </div>
      <div>
        <div class="text-xs font-semibold text-ink-3 uppercase tracking-wide mb-1.5">Telemetry Snapshot at Trigger</div>
        <div class="text-sm font-medium text-ink-2">${def.label}: <span class="font-bold" style="color:${severityColor(metricSeverity(def, snapshot))}">${snapshot.value} ${def.unit}</span></div>
      </div>` : ''}
      <div>
        <div class="text-xs font-semibold text-ink-3 uppercase tracking-wide mb-2.5">Acknowledgment / Resolution History</div>
        <ul class="text-sm space-y-2">
          ${history.map(h => `<li class="flex justify-between text-ink-2 font-medium"><span>${h.label}</span><span class="text-ink-3">${h.time}</span></li>`).join('')}
        </ul>
      </div>
    </div>
  `);
}
