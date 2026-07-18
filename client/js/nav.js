// Global chrome shared by every page — left nav (fixed functional links, not a hierarchy
// tree — see IA doc §02), breadcrumb (shipped levels only: Site, optionally > Device),
// notification bell, global critical-alarm banner, user menu.

const NAV_ITEMS = [
  { key: 'dashboard', label: 'Dashboard', href: 'site.html', icon: 'M3 12l9-9 9 9M5 10v10a1 1 0 001 1h4a1 1 0 001-1v-4h2v4a1 1 0 001 1h4a1 1 0 001-1V10' },
  { key: 'alarms', label: 'Alarms', href: 'alarms.html', icon: 'M15 17h5l-1.4-1.4A2 2 0 0118 14.2V11a6 6 0 10-12 0v3.2a2 2 0 01-.6 1.4L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9' },
  { key: 'process-runs', label: 'Process Runs', href: 'process-runs.html', icon: 'M9 17V7m0 10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h2a2 2 0 012 2m0 10a2 2 0 002 2h2a2 2 0 002-2M9 7a2 2 0 012-2h2a2 2 0 012 2m0 10V7m0 10a2 2 0 002 2h2a2 2 0 002-2V7a2 2 0 00-2-2h-2a2 2 0 00-2 2' },
  { key: 'reports', label: 'Reports', href: 'reports.html', icon: 'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z' },
];

const Nav = {
  render(context) {
    this._renderSidebar(context);
    this._renderTopbar(context);
    this._renderCriticalBanner(context);
  },

  _renderSidebar(context) {
    const el = document.getElementById('sidebar');
    if (!el) return;
    const items = NAV_ITEMS.map(item => {
      const active = context.page === item.key;
      return `<a href="${item.href}" class="flex items-center gap-3 px-4 py-3 rounded-2xl text-sm mx-4 transition ${active ? 'bg-surface-2 text-ink-1 font-bold shadow-panel' : 'text-ink-2 font-medium hover:bg-surface-2/60 hover:text-ink-1'}">
        <svg class="h-4.5 w-4.5 shrink-0" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" stroke-linejoin="round" d="${item.icon}"/></svg>
        ${item.label}
      </a>`;
    }).join('');

    el.innerHTML = `
      <div class="h-20 flex items-center gap-3 px-7">
        <div class="h-8 w-8 rounded-lg flex items-center justify-center text-white font-bold text-sm" style="background:#6396FF">M</div>
        <span class="font-bold text-ink-1 tracking-tight text-lg">Meridian</span>
      </div>
      <div class="px-7 py-5">
        <div class="text-sm font-bold text-ink-1">${getClient(CURRENT_CLIENT_ID).name}</div>
        <div class="text-xs font-medium text-ink-3 mt-1">Site level — Guwahati Factory</div>
      </div>
      <nav class="py-3 space-y-1.5">${items}</nav>
      <div class="mt-auto px-7 py-7 text-xs font-medium text-ink-3 leading-relaxed">
        Mock build &middot; Site Manager only<br/>Region/Org not shipped for this client
      </div>
    `;
  },

  _breadcrumbTrail(context) {
    const site = getSite(context.siteId);
    const trail = [{ label: site.name, href: 'site.html' }];
    if (context.deviceId) {
      const device = getDevice(context.deviceId);
      trail.push({ label: device.name, href: `device.html?device=${device.id}` });
    }
    return trail;
  },

  _renderTopbar(context) {
    const el = document.getElementById('topbar');
    if (!el) return;
    const trail = this._breadcrumbTrail(context);
    const crumbHtml = trail.map((c, i) => {
      const isLast = i === trail.length - 1;
      return `${i > 0 ? '<span class="text-ink-3 mx-2.5">/</span>' : ''}${isLast
        ? `<span class="text-sm font-bold text-ink-1">${c.label}</span>`
        : `<a href="${c.href}" class="text-sm font-medium text-ink-2 hover:text-ink-1">${c.label}</a>`}`;
    }).join('');

    const site = getSite(context.siteId);
    const openAlarms = sortAlarms(alarmsForSite(site.id).filter(a => a.status === 'open'));
    const bellCount = openAlarms.length + NOTICES.length;
    const alarmItems = openAlarms.slice(0, 4).map(a => {
      const d = getDevice(a.deviceId);
      const dot = SEVERITY_META[a.severity].color;
      return `<a href="device.html?device=${d.id}" class="block mx-2 px-3 py-3 hover:bg-surface-2 rounded-xl transition">
        <div class="flex items-center gap-2">
          ${glowDot(dot)}
          <span class="text-xs font-bold text-ink-1">${d.name}</span>
          <span class="text-xs font-medium text-ink-3 ml-auto">${a.time}</span>
        </div>
        <div class="text-xs text-ink-2 mt-1 pl-3.5 line-clamp-2">${a.message}</div>
      </a>`;
    }).join('');
    const noticeItems = NOTICES.map(n => `<div class="px-5 py-3">
        <div class="text-xs text-ink-2">${n.message}</div>
        <div class="text-xs font-medium text-ink-3 mt-1">${n.time}</div>
      </div>`).join('');

    el.innerHTML = `
      <div class="flex items-center min-w-0">${crumbHtml}</div>
      <div class="ml-auto flex items-center gap-4">
        <div class="relative">
          <button id="bell-btn" class="relative h-10 w-10 flex items-center justify-center rounded-full hover:bg-surface-2 text-ink-2 hover:text-ink-1 transition">
            <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" stroke-linejoin="round" d="M15 17h5l-1.4-1.4A2 2 0 0118 14.2V11a6 6 0 10-12 0v3.2a2 2 0 01-.6 1.4L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"/></svg>
            ${bellCount ? `<span class="absolute -top-0.5 -right-0.5 h-4 min-w-4 px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">${bellCount}</span>` : ''}
          </button>
          <div id="bell-dropdown" class="hidden absolute right-0 mt-3 w-80 bg-surface-3 rounded-2xl shadow-panel-hover py-3 z-50 max-h-96 overflow-y-auto">
            <div class="px-5 pb-2 mb-1 text-xs font-bold text-ink-3 uppercase tracking-wide">Open Alarms</div>
            ${alarmItems || '<div class="px-4 py-5 text-center text-sm text-ink-3">No open alarms</div>'}
            <div class="px-5 pb-2 mt-3 mb-1 pt-3 text-xs font-bold text-ink-3 uppercase tracking-wide">System Notices</div>
            ${noticeItems}
          </div>
        </div>
        <div class="flex items-center gap-3 pl-4">
          <div class="h-9 w-9 rounded-full flex items-center justify-center text-xs font-bold text-white" style="background:#6396FF">${CURRENT_USER.name.split(' ').map(n => n[0]).join('')}</div>
          <div class="hidden sm:block leading-tight">
            <div class="text-sm font-bold text-ink-1">${CURRENT_USER.name}</div>
            <div class="text-xs font-medium text-ink-3">${CURRENT_USER.role}</div>
          </div>
          <a href="index.html" class="ml-2 text-xs font-medium text-ink-3 hover:text-ink-1 transition">Log out</a>
        </div>
      </div>
    `;

    const btn = document.getElementById('bell-btn');
    const dropdown = document.getElementById('bell-dropdown');
    btn.addEventListener('click', (e) => { e.stopPropagation(); dropdown.classList.toggle('hidden'); });
    document.addEventListener('click', () => dropdown.classList.add('hidden'));
  },

  // Persistent, dismissible-but-recurring banner for any active Critical alarm in scope
  // (IA §02) — reappears on next navigation, distinct from the bell dropdown.
  _renderCriticalBanner(context) {
    const site = getSite(context.siteId);
    const critical = sortAlarms(alarmsForSite(site.id).filter(a => a.status === 'open' && a.severity === 'critical'));
    const slot = document.getElementById('critical-banner-slot');
    if (!slot) return;
    if (!critical.length) { slot.innerHTML = ''; return; }
    const a = critical[0];
    const d = getDevice(a.deviceId);
    slot.innerHTML = `
      <div class="mx-7 mt-5 rounded-2xl px-6 py-4 flex items-center gap-3 text-sm bg-red-500/10 text-red-400" style="box-shadow:inset 0 0 0 1px rgba(255,123,123,0.3)">
        <svg class="h-4 w-4 shrink-0 glow-pulse" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M12 9v3.75m0 3.75h.007M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
        <span class="font-bold">Critical:</span>
        <a href="device.html?device=${d.id}" class="font-medium text-red-300 hover:text-red-200 underline decoration-red-400/40 hover:decoration-red-200">${d.name} — ${a.message}</a>
        ${critical.length > 1 ? `<span class="text-red-400/70 font-medium">+${critical.length - 1} more critical</span>` : ''}
        <button id="dismiss-banner" class="ml-auto font-medium text-red-400/70 hover:text-red-300 transition">Dismiss</button>
      </div>`;
    document.getElementById('dismiss-banner').addEventListener('click', () => { slot.innerHTML = ''; });
  },
};
