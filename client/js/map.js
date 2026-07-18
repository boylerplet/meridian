// Leaflet + OpenStreetMap tiles (free, no API key). Only loaded on pages that need a map.
window.__maps = window.__maps || [];

function floorStatusColor(floor) {
  const open = alarmsForFloor(floor.id).filter(a => a.status === 'open');
  if (open.some(a => a.severity === 'critical')) return '#dc2626';
  if (open.some(a => a.severity === 'warning')) return '#d97706';
  return '#059669';
}

function renderLocationMap(elId, floors) {
  const el = document.getElementById(elId);
  if (!el || typeof L === 'undefined' || !floors.length) return null;

  const map = L.map(elId, { scrollWheelZoom: false, zoomControl: true });
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 15,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);

  floors.forEach(floor => {
    const machines = getMachinesByFloor(floor.id);
    const open = openCount(alarmsForFloor(floor.id));
    const uptime = avgUptime(machines);
    const color = floorStatusColor(floor);
    const icon = L.divIcon({
      className: '',
      html: `<div style="width:16px;height:16px;border-radius:9999px;background:${color};border:2px solid #fff;box-shadow:0 0 0 1px ${color},0 1px 4px rgba(0,0,0,0.35)"></div>`,
      iconSize: [16, 16],
      iconAnchor: [8, 8],
    });
    const marker = L.marker([floor.lat, floor.lng], { icon }).addTo(map);
    marker.bindTooltip(
      `<div style="min-width:150px">
        <div class="font-semibold text-slate-800 text-xs">${floor.name}</div>
        <div class="text-slate-500 text-xs">${floor.location}</div>
        <div class="text-slate-600 text-xs mt-1">${machines.length} machines &middot; ${uptime}% uptime</div>
        <div class="text-xs font-medium mt-0.5" style="color:${open ? '#dc2626' : '#059669'}">${open ? `${open} open alarm${open > 1 ? 's' : ''}` : 'Healthy'}</div>
      </div>`,
      { direction: 'top', offset: [0, -10], opacity: 1 }
    );
    marker.on('click', () => { window.location.href = `floor.html?floor=${floor.id}`; });
  });

  if (floors.length === 1) {
    map.setView([floors[0].lat, floors[0].lng], 12);
  } else {
    map.fitBounds(L.latLngBounds(floors.map(f => [f.lat, f.lng])), { padding: [40, 40] });
  }

  // Same Tailwind-CDN layout race as the ECharts widgets — force a re-measure once the
  // real grid CSS has landed, otherwise the map locks in a wrong initial size.
  requestAnimationFrame(() => { map.invalidateSize(); requestAnimationFrame(() => map.invalidateSize()); });
  setTimeout(() => map.invalidateSize(), 200);

  window.__maps.push(map);
  return map;
}

window.addEventListener('resize', () => window.__maps.forEach(m => { try { m.invalidateSize(); } catch (e) {} }));
