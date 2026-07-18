import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'

import { api, apiErrorMessage } from '@/lib/api'
import { useCurrentSiteId, useSiteDevices } from '@/hooks/useSiteScope'
import { isBatchOriented } from '@/lib/machine-type-meta'
import { SectionHeader } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { TableShell, TableRow, TableCell } from '@/components/ui/table'
import { Button } from '@/components/ui/button'
import { Chart } from '@/components/chart/Chart'
import { batchCompareChartOption } from '@/components/chart/options'
import type { ProcessRunCompareSeries } from '@/lib/types'

const COLORS = ['#6396FF', '#5FDBA0', '#FFC24E', '#FF7B7B', '#C4A8FF']

export function ProcessRunsPage() {
  const siteId = useCurrentSiteId()
  const { data: devices } = useSiteDevices(siteId)

  const batchDevices = (devices ?? []).filter((d) => isBatchOriented(d.machine_type))
  const [deviceFilter, setDeviceFilter] = useState('all')

  const { data: runs } = useQuery({
    queryKey: ['process-runs', 'site', siteId, deviceFilter],
    queryFn: () => api.processRuns.listForSite(siteId!, { deviceId: deviceFilter === 'all' ? undefined : deviceFilter }),
    enabled: !!siteId,
  })
  const filteredRuns = (runs ?? []).filter((r) => batchDevices.some((d) => d.id === r.device_id))

  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [metric, setMetric] = useState('')
  const [compareError, setCompareError] = useState<string | null>(null)
  const [compareSeries, setCompareSeries] = useState<ProcessRunCompareSeries[] | null>(null)

  const deviceName = (id: string) => devices?.find((d) => d.id === id)?.name ?? id

  function toggleRun(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
    setCompareSeries(null)
  }

  const selectedRuns = filteredRuns.filter((r) => selectedIds.includes(r.id))
  const selectedMachineTypeIds = new Set(selectedRuns.map((r) => r.machine_type_id))
  const singleMachineTypeId = selectedMachineTypeIds.size === 1 ? [...selectedMachineTypeIds][0] : undefined

  const { data: metricRanges } = useQuery({
    queryKey: ['machine-type-metrics', singleMachineTypeId],
    queryFn: () => api.org.machineTypes.metrics(singleMachineTypeId!),
    enabled: !!singleMachineTypeId,
  })

  async function handleCompare() {
    setCompareError(null)
    setCompareSeries(null)
    if (selectedIds.length < 2) {
      setCompareError('Select at least 2 runs to compare.')
      return
    }
    if (selectedMachineTypeIds.size > 1) {
      setCompareError("Selected runs must all be the same machine type — metrics aren't comparable across types.")
      return
    }
    if (!metric) {
      setCompareError('Pick a metric to compare.')
      return
    }
    try {
      const series = await api.processRuns.compare(selectedIds, metric)
      setCompareSeries(series)
    } catch (err) {
      setCompareError(apiErrorMessage(err))
    }
  }

  if (!siteId) return <p className="text-ink-3">No site in your access scope.</p>

  return (
    <div className="space-y-6">
      <SectionHeader title="Process Runs" sub="Batch-oriented devices only" />

      <Select value={deviceFilter} onValueChange={(v) => v && setDeviceFilter(v)}>
        <SelectTrigger>
          <SelectValue placeholder="Device" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All devices</SelectItem>
          {batchDevices.map((d) => (
            <SelectItem key={d.id} value={d.id}>
              {d.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <TableShell headers={['', 'Run', 'Device', 'Started', 'Status']} colSpan={5} isEmpty={filteredRuns.length === 0}>
        {filteredRuns.map((r) => (
          <TableRow key={r.id}>
            <TableCell>
              <input type="checkbox" className="accent-sky-500" checked={selectedIds.includes(r.id)} onChange={() => toggleRun(r.id)} />
            </TableCell>
            <TableCell className="font-mono text-xs text-ink-3">{r.id.slice(0, 8)}</TableCell>
            <TableCell className="text-ink-1 font-semibold">{deviceName(r.device_id)}</TableCell>
            <TableCell className="text-ink-2">{new Date(r.started_at).toLocaleString()}</TableCell>
            <TableCell className="text-ink-2">{r.status === 'in_progress' ? 'In Progress' : 'Completed'}</TableCell>
          </TableRow>
        ))}
      </TableShell>

      <div className="border-t border-white/[0.06] pt-6 space-y-4">
        <div className="text-sm font-bold text-ink-1">Batch Comparison</div>
        <div className="flex items-center gap-3">
          <Select value={metric} onValueChange={(v) => v && setMetric(v)}>
            <SelectTrigger className="w-56">
              <SelectValue placeholder="Metric to compare" />
            </SelectTrigger>
            <SelectContent>
              {(metricRanges ?? []).map((m) => (
                <SelectItem key={m.metric_id} value={m.metric_id}>
                  {m.metric_id}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button onClick={handleCompare} variant="secondary">
            Compare Selected
          </Button>
        </div>
        {compareError && <p className="text-sm text-amber-400">{compareError}</p>}
        {compareSeries && (
          <div className="h-64">
            <Chart
              option={batchCompareChartOption(
                compareSeries.map((s, i) => ({ name: deviceName(s.deviceId), color: COLORS[i % COLORS.length], data: s.points })),
                {}
              )}
            />
          </div>
        )}
      </div>
    </div>
  )
}
