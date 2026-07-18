import { useQueries, useQuery } from '@tanstack/react-query'

import { api } from '@/lib/api'
import { rangeFor } from '@/lib/resolution'
import { Card } from '@/components/ui/card'
import { TableShell, TableRow, TableCell } from '@/components/ui/table'
import { Chart } from '@/components/chart/Chart'
import { multiLineChartOption } from '@/components/chart/options'

const ZONE_METRICS = [
  { id: 'zone1_temp', name: 'Zone 1', color: '#6396FF' },
  { id: 'zone2_temp', name: 'Zone 2', color: '#5FDBA0' },
  { id: 'zone3_temp', name: 'Zone 3', color: '#FFC24E' },
]

export function BlastFurnacePanels({ deviceId }: { deviceId: string }) {
  const { from, to } = rangeFor('raw')
  const zoneResults = useQueries({
    queries: ZONE_METRICS.map((m) => ({
      queryKey: ['telemetry', 'series', deviceId, m.id, 'raw'],
      queryFn: () => api.telemetry.series(deviceId, { metric: m.id, from, to, resolution: 'raw' as const }),
    })),
  })
  const { data: runs } = useQuery({
    queryKey: ['process-runs', 'device', deviceId],
    queryFn: () => api.processRuns.listForDevice(deviceId),
  })

  const series = ZONE_METRICS.map((m, i) => ({
    name: m.name,
    color: m.color,
    data: (zoneResults[i].data ?? []).map((p) => ({ t: new Date(p.time).getTime(), v: p.value })),
  }))
  const recentRuns = (runs ?? []).slice(0, 3)

  return (
    <div className="grid md:grid-cols-2 gap-4">
      <Card className="p-6">
        <div className="text-sm font-bold text-ink-1 mb-4">Multi-Zone Temperature</div>
        <div className="h-48">
          <Chart option={multiLineChartOption(series, { unit: 'celsius' })} />
        </div>
      </Card>
      <Card className="p-6">
        <div className="text-sm font-bold text-ink-1 mb-4">Process Runs (Smelting Cycles)</div>
        <TableShell headers={['Run', 'Started', 'Iron Output']} colSpan={3} isEmpty={recentRuns.length === 0}>
          {recentRuns.map((r) => (
            <TableRow key={r.id}>
              <TableCell className="font-mono text-xs text-ink-3">{r.id.slice(0, 8)}</TableCell>
              <TableCell className="text-ink-2">{new Date(r.started_at).toLocaleDateString()}</TableCell>
              <TableCell className="text-ink-2">{String(r.details.iron_output_kg ?? '—')} kg</TableCell>
            </TableRow>
          ))}
        </TableShell>
      </Card>
    </div>
  )
}
