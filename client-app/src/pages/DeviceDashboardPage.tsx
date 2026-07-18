import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'

import { api } from '@/lib/api'
import { useMachineTypes } from '@/hooks/useSiteScope'
import { useLiveAlarmsForDevice } from '@/hooks/useLiveAlarms'
import { useTelemetrySeries } from '@/hooks/useTelemetrySeries'
import type { Resolution } from '@/lib/types'
import { Card, KpiCard, SectionHeader } from '@/components/ui/card'
import { StatusBadge, TypeBadge, SeverityBadge } from '@/components/ui/badge'
import { FilterChip } from '@/components/ui/filter-chip'
import { Chart } from '@/components/chart/Chart'
import { lineChartOption } from '@/components/chart/options'
import { TeaWitheringPanels } from '@/widgets/TeaWitheringPanels'
import { BlastFurnacePanels } from '@/widgets/BlastFurnacePanels'

const RESOLUTIONS: Resolution[] = ['raw', '5min', 'hourly', 'daily']

function MetricChart({
  deviceId,
  metricId,
  label,
  unit,
  resolution,
}: {
  deviceId: string
  metricId: string
  label: string
  unit: string
  resolution: Resolution
}) {
  const { data } = useTelemetrySeries(deviceId, metricId, resolution)
  const series = (data ?? []).map((p) => ({ t: new Date(p.time).getTime(), v: p.value }))
  return (
    <div>
      <div className="text-xs font-semibold text-ink-3 mb-2">{label}</div>
      <div className="h-40">
        <Chart option={lineChartOption(series, { unit })} />
      </div>
    </div>
  )
}

export function DeviceDashboardPage() {
  const { id } = useParams<{ id: string }>()
  const { data: device } = useQuery({ queryKey: ['device', id], queryFn: () => api.org.devices.get(id!), enabled: !!id })
  const { data: machineTypes } = useMachineTypes()
  const machineType = machineTypes?.find((mt) => mt.key === device?.machine_type)
  const { data: dashboardConfig } = useQuery({
    queryKey: ['dashboard-config', machineType?.id],
    queryFn: () => api.dashboardConfig.get(machineType!.id),
    enabled: !!machineType,
  })
  const { data: kpis } = useQuery({ queryKey: ['kpis', 'device', id], queryFn: () => api.kpis.device(id!), enabled: !!id })
  const { data: alarms } = useLiveAlarmsForDevice(id)

  const [selectedMetrics, setSelectedMetrics] = useState<string[] | null>(null)
  const [resolution, setResolution] = useState<Resolution>('raw')

  if (!device) return <p className="text-ink-3">Loading device…</p>

  const chartMetrics = dashboardConfig?.charts.filter((c) => c.chartType === 'line') ?? []
  const activeMetrics = selectedMetrics ?? chartMetrics.map((c) => c.metricId)
  const openAlarms = (alarms ?? []).filter((a) => a.status === 'open')

  function toggleMetric(metricId: string) {
    setSelectedMetrics((prev) => {
      const base = prev ?? chartMetrics.map((c) => c.metricId)
      return base.includes(metricId) ? base.filter((m) => m !== metricId) : [...base, metricId]
    })
  }

  return (
    <div className="space-y-8">
      <div className="flex items-center gap-3">
        <h1 className="text-2xl font-bold text-ink-1 tracking-tight">{device.name}</h1>
        <StatusBadge status={device.enabled ? 'running' : 'idle'} />
      </div>
      <div className="flex items-center gap-2 -mt-6">
        <TypeBadge label={machineType?.name ?? device.machine_type} />
        <span className="text-xs text-ink-3">interval {device.interval_seconds}s</span>
      </div>

      {openAlarms.length > 0 && (
        <div className="rounded-2xl p-4 bg-red-500/10 border border-red-500/20">
          <div className="flex items-center gap-2 text-sm font-semibold text-red-400">
            <SeverityBadge severity={openAlarms[0].severity} />
            {openAlarms[0].message}
          </div>
          {openAlarms.length > 1 && <div className="text-xs text-ink-3 mt-1">+{openAlarms.length - 1} more active</div>}
        </div>
      )}

      {(kpis ?? []).length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {(kpis ?? []).slice(0, 3).map((kpi) => (
            <KpiCard key={kpi.key} label={kpi.label} value={`${kpi.value}${kpi.unit ?? ''}`} />
          ))}
        </div>
      )}

      {device.machine_type === 'tea_withering' && <TeaWitheringPanels deviceId={device.id} />}
      {device.machine_type === 'blast_furnace' && <BlastFurnacePanels deviceId={device.id} />}

      <div>
        <div className="flex items-center justify-between mb-4">
          <SectionHeader title="Telemetry" />
          <div className="flex gap-2">
            {RESOLUTIONS.map((r) => (
              <FilterChip key={r} active={resolution === r} onClick={() => setResolution(r)}>
                {r}
              </FilterChip>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap gap-2 mb-6">
          {chartMetrics.map((c) => (
            <FilterChip key={c.metricId} active={activeMetrics.includes(c.metricId)} onClick={() => toggleMetric(c.metricId)}>
              {c.label}
            </FilterChip>
          ))}
        </div>
        <Card className="p-6 grid md:grid-cols-2 gap-6">
          {activeMetrics.map((metricId) => {
            const chart = chartMetrics.find((c) => c.metricId === metricId)
            if (!chart) return null
            return <MetricChart key={metricId} deviceId={device.id} metricId={metricId} label={chart.label} unit={chart.unit} resolution={resolution} />
          })}
          {activeMetrics.length === 0 && <p className="text-ink-3 text-sm">No metrics selected.</p>}
        </Card>
      </div>

      <div>
        <SectionHeader title="Alarm History" />
        <div className="space-y-2">
          {(alarms ?? []).map((a) => (
            <div key={a.id} className="flex items-center justify-between p-3 rounded-2xl bg-surface-2">
              <div className="flex items-center gap-3">
                <SeverityBadge severity={a.severity} />
                <span className="text-sm text-ink-2">{a.message}</span>
              </div>
              <span className="text-xs text-ink-3">{new Date(a.triggered_at).toLocaleString()}</span>
            </div>
          ))}
          {(alarms ?? []).length === 0 && <p className="text-ink-3 text-sm">No alarms for this device.</p>}
        </div>
      </div>
    </div>
  )
}
