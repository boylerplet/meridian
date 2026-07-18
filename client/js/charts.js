// Thin ECharts wrappers. All created instances are tracked so a single resize
// listener (see layout.js) can keep them responsive without per-page wiring.
window.__charts = window.__charts || [];

function hexToRgba(hex, alpha) {
  const v = hex.replace('#', '');
  const r = parseInt(v.substring(0, 2), 16), g = parseInt(v.substring(2, 4), 16), b = parseInt(v.substring(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

// Tailwind's CDN build injects the actual grid/flex CSS via a MutationObserver *after*
// our innerHTML runs, so a chart initialized synchronously right after insertion measures
// its container before the real layout has applied and locks in the wrong canvas size.
// Re-resizing across the next couple of frames (plus a short delayed fallback) corrects it
// without every page script having to know about the race.
function scheduleResize(chart) {
  requestAnimationFrame(() => {
    chart.resize();
    requestAnimationFrame(() => chart.resize());
  });
  setTimeout(() => chart.resize(), 200);
}

const CHART_INK = { axis: '#8A8DA0', line: 'rgba(255,255,255,0.08)', tooltipBg: '#383C4E', tooltipBorder: 'rgba(255,255,255,0.1)', text: '#F4F5F9' };

function baseAxis(unit) {
  return {
    axisLabel: { fontSize: 10, color: CHART_INK.axis, fontFamily: 'Space Grotesk, sans-serif' },
    axisLine: { lineStyle: { color: CHART_INK.line } },
    splitLine: { lineStyle: { color: CHART_INK.line } },
    name: unit || '',
    nameTextStyle: { color: CHART_INK.axis, fontSize: 10 },
  };
}

function baseTooltip(extra = {}) {
  return Object.assign({
    backgroundColor: CHART_INK.tooltipBg,
    borderColor: CHART_INK.tooltipBorder,
    borderWidth: 1,
    borderRadius: 12,
    padding: [8, 12],
    textStyle: { color: CHART_INK.text, fontSize: 12, fontFamily: 'Space Grotesk, sans-serif' },
    extraCssText: 'box-shadow: 0 20px 40px -24px rgba(0,0,0,0.9);',
  }, extra);
}

function lineChart(elId, series, opts = {}) {
  const el = document.getElementById(elId);
  if (!el) return null;
  const color = opts.color || '#6396FF';
  const chart = echarts.init(el);
  chart.setOption({
    grid: { left: 44, right: 16, top: 16, bottom: 28 },
    tooltip: baseTooltip({ trigger: 'axis', valueFormatter: v => `${v} ${opts.unit || ''}` }),
    xAxis: { type: 'time', axisLabel: { fontSize: 10, color: CHART_INK.axis }, axisLine: { lineStyle: { color: CHART_INK.line } }, splitLine: { show: false } },
    yAxis: Object.assign({ type: 'value' }, baseAxis(opts.unit)),
    series: [{
      type: 'line', data: series.map(p => [p.t, p.v]), showSymbol: false, smooth: true,
      lineStyle: { color, width: 2 },
      areaStyle: { color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: hexToRgba(color, 0.22) }, { offset: 1, color: hexToRgba(color, 0) }] } },
    }],
  });
  window.__charts.push(chart);
  scheduleResize(chart);
  return chart;
}

function multiLineChart(elId, seriesList, opts = {}) {
  const el = document.getElementById(elId);
  if (!el) return null;
  const chart = echarts.init(el);
  chart.setOption({
    grid: { left: 44, right: 16, top: 36, bottom: 28 },
    tooltip: baseTooltip({ trigger: 'axis' }),
    legend: { top: 0, textStyle: { fontSize: 11, color: CHART_INK.axis, fontFamily: 'Space Grotesk, sans-serif' } },
    xAxis: { type: 'time', axisLabel: { fontSize: 10, color: CHART_INK.axis }, axisLine: { lineStyle: { color: CHART_INK.line } }, splitLine: { show: false } },
    yAxis: Object.assign({ type: 'value' }, baseAxis(opts.unit)),
    series: seriesList.map(s => ({
      name: s.name, type: 'line', data: s.data.map(p => [p.t, p.v]), showSymbol: false, smooth: true,
      lineStyle: { color: s.color, width: 2 },
    })),
  });
  window.__charts.push(chart);
  scheduleResize(chart);
  return chart;
}

// Batch-relative comparison chart — x axis is minutes-since-batch-start (numeric), not
// wall-clock time, so runs that started at different times overlay meaningfully.
function batchCompareChart(elId, seriesList, opts = {}) {
  const el = document.getElementById(elId);
  if (!el) return null;
  const chart = echarts.init(el);
  chart.setOption({
    grid: { left: 44, right: 16, top: 36, bottom: 40 },
    tooltip: baseTooltip({ trigger: 'axis' }),
    legend: { top: 0, textStyle: { fontSize: 11, color: CHART_INK.axis, fontFamily: 'Space Grotesk, sans-serif' } },
    xAxis: Object.assign({ type: 'value' }, baseAxis('min since start')),
    yAxis: Object.assign({ type: 'value' }, baseAxis(opts.unit)),
    series: seriesList.map(s => ({
      name: s.name, type: 'line', data: s.data.map(p => [p.x, p.v]), showSymbol: false, smooth: true,
      lineStyle: { color: s.color, width: 2 },
    })),
  });
  window.__charts.push(chart);
  scheduleResize(chart);
  return chart;
}

function barChart(elId, categories, values, opts = {}) {
  const el = document.getElementById(elId);
  if (!el) return null;
  const chart = echarts.init(el);
  chart.setOption({
    grid: { left: 40, right: 16, top: 16, bottom: 32 },
    tooltip: baseTooltip({ trigger: 'axis', valueFormatter: v => `${v}${opts.unit || ''}` }),
    xAxis: { type: 'category', data: categories, axisLabel: { fontSize: 10, color: CHART_INK.axis }, axisLine: { lineStyle: { color: CHART_INK.line } } },
    yAxis: Object.assign({ type: 'value' }, baseAxis(opts.unit)),
    series: [{ type: 'bar', data: values, itemStyle: { color: opts.color || '#6396FF', borderRadius: [6, 6, 0, 0] }, barWidth: '46%' }],
  });
  window.__charts.push(chart);
  scheduleResize(chart);
  return chart;
}

function sparkline(elId, series, color = '#6396FF') {
  const el = document.getElementById(elId);
  if (!el) return null;
  const chart = echarts.init(el);
  chart.setOption({
    grid: { left: 0, right: 0, top: 4, bottom: 0 },
    xAxis: { type: 'time', show: false },
    yAxis: { type: 'value', show: false, scale: true },
    tooltip: { show: false },
    series: [{ type: 'line', data: series.map(p => [p.t, p.v]), showSymbol: false, smooth: true, lineStyle: { color, width: 1.5 } }],
  });
  window.__charts.push(chart);
  scheduleResize(chart);
  return chart;
}

function gaugeChart(elId, value, opts = {}) {
  const el = document.getElementById(elId);
  if (!el) return null;
  const min = opts.min ?? 0, max = opts.max ?? 100;
  const chart = echarts.init(el);
  chart.setOption({
    series: [{
      type: 'gauge', min, max, radius: '85%', startAngle: 210, endAngle: -30,
      progress: { show: true, width: 10, itemStyle: { color: opts.color || '#6396FF' } },
      axisLine: { lineStyle: { width: 10, color: [[1, 'rgba(255,255,255,0.08)']] } },
      pointer: { show: false }, axisTick: { show: false }, splitLine: { show: false }, axisLabel: { show: false }, anchor: { show: false },
      detail: {
        valueAnimation: true, fontSize: 20, fontWeight: 600, color: CHART_INK.text, offsetCenter: [0, '10%'], fontFamily: 'Space Grotesk, sans-serif',
        formatter: v => `${v}${opts.unit || ''}`,
      },
      title: { show: !!opts.title, fontSize: 11, color: CHART_INK.axis, offsetCenter: [0, '70%'] },
      data: [{ value, name: opts.title || '' }],
    }],
  });
  window.__charts.push(chart);
  scheduleResize(chart);
  return chart;
}

window.addEventListener('resize', () => window.__charts.forEach(c => { try { c.resize(); } catch (e) {} }));
