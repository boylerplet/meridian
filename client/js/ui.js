// Shared presentational helpers — build markup strings, no DOM state of their own.

// Resolved hex per Tailwind color-family name (mirrors js/theme-config.js's palette
// overrides) — needed anywhere a real color value has to reach inline style (glow
// box-shadows, chart series) rather than a Tailwind class.
const GLOW_HEX = { emerald: '#5FDBA0', amber: '#FFC24E', red: '#FF7B7B', sky: '#6396FF', slate: '#8B8FA1' };

function glowDot(colorName, opts = {}) {
  const hex = GLOW_HEX[colorName] || GLOW_HEX.slate;
  const pulse = opts.pulse ? ' glow-pulse' : '';
  return `<span class="h-1.5 w-1.5 rounded-full shrink-0${pulse}" style="background:${hex};box-shadow:0 0 6px 1px ${hex}80"></span>`;
}

function statusBadge(status) {
  const m = STATUS_META[status];
  return `<span class="inline-flex items-center gap-2 text-xs font-medium text-ink-2">
    ${glowDot(m.color, { pulse: status === 'alarm' })}${m.label}
  </span>`;
}

function severityBadge(severity) {
  const m = SEVERITY_META[severity];
  return `<span class="inline-flex items-center gap-2 text-xs font-medium text-ink-2">${glowDot(m.color, { pulse: severity === 'critical' })}${m.label}</span>`;
}

function alarmStatusBadge(status) {
  const m = ALARM_STATUS_META[status];
  return `<span class="inline-flex items-center gap-2 text-xs font-medium text-ink-2">${glowDot(m.color)}${m.label}</span>`;
}

function typeBadge(machineType) {
  return `<span class="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-surface-3 text-ink-2">${TYPE_META[machineType].label}</span>`;
}

function severityColor(sev) {
  return { normal: GLOW_HEX.emerald, warning: GLOW_HEX.amber, critical: GLOW_HEX.red, offline: GLOW_HEX.slate }[sev] || GLOW_HEX.emerald;
}

function kpiCard(label, value, opts = {}) {
  const accent = opts.accent ? `text-${opts.accent}-400` : 'text-ink-1';
  const sub = opts.sub ? `<div class="text-xs font-medium text-ink-3 mt-1.5">${opts.sub}</div>` : '';
  // A tinted card, not just colored text, is what actually makes the important number pop
  // out of a grid at a glance — a wash of the accent hue behind the number, not a hard fill.
  const wash = opts.accent ? `background:linear-gradient(155deg, ${GLOW_HEX[opts.accent]}22, #2D303F 55%)` : '';
  return `<div class="rounded-2xl shadow-panel p-7 bg-surface-2" style="${wash}">
    <div class="text-xs font-semibold text-ink-3 uppercase tracking-wide">${label}</div>
    <div class="text-4xl font-bold tracking-tight ${accent} mt-3">${value}</div>
    ${sub}
  </div>`;
}

function progressBar(pct, color = 'emerald') {
  const clamped = Math.max(0, Math.min(100, pct));
  return `<div class="w-full h-1.5 bg-surface-3 rounded-full overflow-hidden">
    <div class="h-full bg-${color}-500 rounded-full" style="width:${clamped}%"></div>
  </div>`;
}

function sectionHeader(title, sub) {
  return `<div class="mb-5">
    <h2 class="text-lg font-bold text-ink-1 tracking-tight">${title}</h2>
    ${sub ? `<p class="text-sm font-medium text-ink-3 mt-1">${sub}</p>` : ''}
  </div>`;
}

function card(innerHtml, extraClass = '') {
  return `<div class="bg-surface-2 rounded-3xl shadow-panel ${extraClass}">${innerHtml}</div>`;
}

function tableShell(headers, rowsHtml, emptyLabel = 'Nothing to show') {
  return `<div class="overflow-x-auto">
    <table class="w-full text-sm">
      <thead>
        <tr class="text-left text-xs font-semibold text-ink-3 uppercase tracking-wide">
          ${headers.map(h => `<th class="py-4 px-5 first:pl-7 last:pr-7">${h}</th>`).join('')}
        </tr>
      </thead>
      <tbody class="divide-y divide-white/[0.06]">
        ${rowsHtml.length ? rowsHtml.join('') : `<tr><td colspan="${headers.length}" class="py-8 px-7 text-center text-ink-3">${emptyLabel}</td></tr>`}
      </tbody>
    </table>
  </div>`;
}

function filterChip(label, value, active, extraAttrs = '') {
  return `<button data-filter-value="${value}" ${extraAttrs} class="filter-chip px-4 py-2 text-xs font-semibold rounded-full transition ${active ? 'bg-sky-500 text-white' : 'bg-surface-2 text-ink-2 hover:bg-surface-3'}">${label}</button>`;
}

function alarmRow(alarm, opts = {}) {
  const device = getDevice(alarm.deviceId);
  return `<tr class="hover:bg-surface-3/60 transition cursor-pointer" data-alarm-id="${alarm.id}">
    <td class="py-4 px-5 pl-7">${severityBadge(alarm.severity)}</td>
    <td class="py-4 px-5">
      <span class="font-semibold text-ink-1">${device.name}</span>
      ${opts.showType ? `<div class="text-xs font-medium text-ink-3 mt-0.5">${TYPE_META[device.machineType].label}</div>` : ''}
    </td>
    <td class="py-4 px-5 text-ink-2 max-w-md">${alarm.message}</td>
    <td class="py-4 px-5 text-ink-3 whitespace-nowrap">${alarm.time}</td>
    <td class="py-4 px-5 pr-7">${alarmStatusBadge(alarm.status)}</td>
  </tr>`;
}

function runRow(run, opts = {}) {
  const device = getDevice(run.deviceId);
  const statusHtml = run.status === 'in-progress'
    ? `<span class="inline-flex items-center gap-2 text-xs font-medium text-ink-2">${glowDot('sky', { pulse: true })}In Progress</span>`
    : `<span class="inline-flex items-center gap-2 text-xs font-medium text-ink-2">${glowDot('slate')}Completed</span>`;
  const isTea = run.machineType === 'tea_withering';
  const checkbox = opts.comparable
    ? `<td class="py-4 px-5 pl-7"><input type="checkbox" class="run-compare-check accent-sky-500" data-run-id="${run.id}" data-device-id="${run.deviceId}" /></td>`
    : '';
  return `<tr class="hover:bg-surface-3/60 transition">
    ${checkbox}
    <td class="py-4 px-5 ${opts.comparable ? '' : 'pl-7'} font-mono text-xs text-ink-3">${run.id}</td>
    <td class="py-4 px-5"><a href="device.html?device=${device.id}" class="font-semibold text-ink-1 hover:text-sky-400">${device.name}</a></td>
    <td class="py-4 px-5 text-ink-2">${isTea ? run.recipe : 'Smelting Cycle'}</td>
    <td class="py-4 px-5 text-ink-2">${run.operator}</td>
    <td class="py-4 px-5 text-ink-2">${run.start}</td>
    <td class="py-4 px-5 text-ink-2">${run.durationMin} min</td>
    <td class="py-4 px-5 text-ink-2">${isTea ? `${run.qualityScore} / 100` : `${run.ironOutputKg} kg Fe`}</td>
    <td class="py-4 px-5 pr-7">${statusHtml}</td>
  </tr>`;
}

function deviceCardSnapshot(device) {
  const primaries = PRIMARY_METRICS_BY_TYPE[device.machineType].slice(0, 3);
  return primaries.map(id => {
    const def = metricDef(device.machineType, id);
    const entry = device.current[id];
    const sev = device.status === 'idle' ? 'offline' : metricSeverity(def, entry);
    return `<div>
      <div class="text-xs font-medium text-ink-3">${def.label}</div>
      <div class="text-base font-bold tracking-tight mt-0.5" style="color:${severityColor(sev)}">${entry.value}${def.unit}</div>
    </div>`;
  }).join('');
}

function downloadCsv(filename, rows) {
  const csv = rows.map(row => row.map(cell => {
    const s = String(cell);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function openModal(innerHtml) {
  let root = document.getElementById('modal-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'modal-root';
    document.body.appendChild(root);
  }
  root.innerHTML = `
    <div class="fixed inset-0 bg-black/50 backdrop-blur-sm z-40 flex items-center justify-center p-6" id="modal-backdrop">
      <div class="bg-surface-3 rounded-3xl shadow-panel-hover max-w-lg w-full max-h-[85vh] overflow-y-auto text-ink-1">${innerHtml}</div>
    </div>`;
  document.getElementById('modal-backdrop').addEventListener('click', (e) => {
    if (e.target.id === 'modal-backdrop') closeModal();
  });
}
function closeModal() {
  const root = document.getElementById('modal-root');
  if (root) root.innerHTML = '';
}
