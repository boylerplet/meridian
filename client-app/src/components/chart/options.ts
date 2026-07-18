import type { EChartsOption } from "echarts"

// Dark ECharts theming — ported from client/js/charts.js's CHART_INK/baseAxis/
// baseTooltip, same values, same "Space Grotesk" font in every label.
export const CHART_INK = {
  axis: "#8A8DA0",
  line: "rgba(255,255,255,0.08)",
  tooltipBg: "#383C4E",
  tooltipBorder: "rgba(255,255,255,0.1)",
  text: "#F4F5F9",
}

export function hexToRgba(hex: string, alpha: number): string {
  const v = hex.replace("#", "")
  const r = parseInt(v.substring(0, 2), 16)
  const g = parseInt(v.substring(2, 4), 16)
  const b = parseInt(v.substring(4, 6), 16)
  return `rgba(${r},${g},${b},${alpha})`
}

function baseAxis(unit?: string) {
  return {
    axisLabel: { fontSize: 10, color: CHART_INK.axis, fontFamily: "Space Grotesk, sans-serif" },
    axisLine: { lineStyle: { color: CHART_INK.line } },
    splitLine: { lineStyle: { color: CHART_INK.line } },
    name: unit ?? "",
    nameTextStyle: { color: CHART_INK.axis, fontSize: 10 },
  }
}

function baseTooltip(extra: Record<string, unknown> = {}) {
  return {
    backgroundColor: CHART_INK.tooltipBg,
    borderColor: CHART_INK.tooltipBorder,
    borderWidth: 1,
    borderRadius: 12,
    padding: [8, 12],
    textStyle: { color: CHART_INK.text, fontSize: 12, fontFamily: "Space Grotesk, sans-serif" },
    extraCssText: "box-shadow: 0 20px 40px -24px rgba(0,0,0,0.9);",
    ...extra,
  }
}

export type SeriesPoint = { t: number; v: number | null }

export function lineChartOption(series: SeriesPoint[], opts: { unit?: string; color?: string } = {}): EChartsOption {
  const color = opts.color ?? "#6396FF"
  return {
    grid: { left: 44, right: 16, top: 16, bottom: 28 },
    tooltip: baseTooltip({ trigger: "axis", valueFormatter: (v: unknown) => `${v} ${opts.unit ?? ""}` }),
    xAxis: { type: "time", axisLabel: { fontSize: 10, color: CHART_INK.axis }, axisLine: { lineStyle: { color: CHART_INK.line } }, splitLine: { show: false } },
    yAxis: { type: "value", ...baseAxis(opts.unit) },
    series: [
      {
        type: "line",
        data: series.map((p) => [p.t, p.v]),
        showSymbol: false,
        smooth: true,
        lineStyle: { color, width: 2 },
        areaStyle: {
          color: {
            type: "linear",
            x: 0, y: 0, x2: 0, y2: 1,
            colorStops: [
              { offset: 0, color: hexToRgba(color, 0.22) },
              { offset: 1, color: hexToRgba(color, 0) },
            ],
          },
        },
      },
    ],
  } as EChartsOption
}

export type NamedSeries = { name: string; color: string; data: SeriesPoint[] }

export function multiLineChartOption(seriesList: NamedSeries[], opts: { unit?: string } = {}): EChartsOption {
  return {
    grid: { left: 44, right: 16, top: 36, bottom: 28 },
    tooltip: baseTooltip({ trigger: "axis" }),
    legend: { top: 0, textStyle: { fontSize: 11, color: CHART_INK.axis, fontFamily: "Space Grotesk, sans-serif" } },
    xAxis: { type: "time", axisLabel: { fontSize: 10, color: CHART_INK.axis }, axisLine: { lineStyle: { color: CHART_INK.line } }, splitLine: { show: false } },
    yAxis: { type: "value", ...baseAxis(opts.unit) },
    series: seriesList.map((s) => ({
      name: s.name,
      type: "line",
      data: s.data.map((p) => [p.t, p.v]),
      showSymbol: false,
      smooth: true,
      lineStyle: { color: s.color, width: 2 },
    })),
  } as EChartsOption
}

export type ElapsedSeries = { name: string; color: string; data: { elapsedSeconds: number; value: number | null }[] }

// Batch-relative comparison chart — x axis is elapsed-seconds-since-batch-start
// (numeric), not wall-clock, so runs started at different times overlay meaningfully.
// main-api's GET /process-runs/compare already returns elapsedSeconds per point.
export function batchCompareChartOption(seriesList: ElapsedSeries[], opts: { unit?: string } = {}): EChartsOption {
  return {
    grid: { left: 44, right: 16, top: 36, bottom: 40 },
    tooltip: baseTooltip({ trigger: "axis" }),
    legend: { top: 0, textStyle: { fontSize: 11, color: CHART_INK.axis, fontFamily: "Space Grotesk, sans-serif" } },
    xAxis: { type: "value", ...baseAxis("sec since start") },
    yAxis: { type: "value", ...baseAxis(opts.unit) },
    series: seriesList.map((s) => ({
      name: s.name,
      type: "line",
      data: s.data.map((p) => [p.elapsedSeconds, p.value]),
      showSymbol: false,
      smooth: true,
      lineStyle: { color: s.color, width: 2 },
    })),
  } as EChartsOption
}

export function barChartOption(categories: string[], values: number[], opts: { unit?: string; color?: string } = {}): EChartsOption {
  return {
    grid: { left: 40, right: 16, top: 16, bottom: 32 },
    tooltip: baseTooltip({ trigger: "axis", valueFormatter: (v: unknown) => `${v}${opts.unit ?? ""}` }),
    xAxis: { type: "category", data: categories, axisLabel: { fontSize: 10, color: CHART_INK.axis }, axisLine: { lineStyle: { color: CHART_INK.line } } },
    yAxis: { type: "value", ...baseAxis(opts.unit) },
    series: [{ type: "bar", data: values, itemStyle: { color: opts.color ?? "#6396FF", borderRadius: [6, 6, 0, 0] }, barWidth: "46%" }],
  } as EChartsOption
}

export function sparklineOption(series: SeriesPoint[], color = "#6396FF"): EChartsOption {
  return {
    grid: { left: 0, right: 0, top: 4, bottom: 0 },
    xAxis: { type: "time", show: false },
    yAxis: { type: "value", show: false, scale: true },
    tooltip: { show: false },
    series: [{ type: "line", data: series.map((p) => [p.t, p.v]), showSymbol: false, smooth: true, lineStyle: { color, width: 1.5 } }],
  } as EChartsOption
}

export function gaugeChartOption(value: number, opts: { min?: number; max?: number; unit?: string; color?: string; title?: string } = {}): EChartsOption {
  const min = opts.min ?? 0
  const max = opts.max ?? 100
  return {
    series: [
      {
        type: "gauge",
        min, max, radius: "85%", startAngle: 210, endAngle: -30,
        progress: { show: true, width: 10, itemStyle: { color: opts.color ?? "#6396FF" } },
        axisLine: { lineStyle: { width: 10, color: [[1, "rgba(255,255,255,0.08)"]] } },
        pointer: { show: false }, axisTick: { show: false }, splitLine: { show: false }, axisLabel: { show: false }, anchor: { show: false },
        detail: {
          valueAnimation: true, fontSize: 20, fontWeight: 600, color: CHART_INK.text, offsetCenter: [0, "10%"], fontFamily: "Space Grotesk, sans-serif",
          formatter: (v: number) => `${v}${opts.unit ?? ""}`,
        },
        title: { show: !!opts.title, fontSize: 11, color: CHART_INK.axis, offsetCenter: [0, "70%"] },
        data: [{ value, name: opts.title ?? "" }],
      },
    ],
  } as EChartsOption
}
