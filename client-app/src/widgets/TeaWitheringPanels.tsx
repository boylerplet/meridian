import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'

import { api } from '@/lib/api'
import { Card } from '@/components/ui/card'
import { TableShell, TableRow, TableCell } from '@/components/ui/table'

export function TeaWitheringPanels({ deviceId }: { deviceId: string }) {
  const { data: runs } = useQuery({
    queryKey: ['process-runs', 'device', deviceId],
    queryFn: () => api.processRuns.listForDevice(deviceId),
  })
  const activeRun = runs?.find((r) => r.status === 'in_progress')
  const recentRuns = (runs ?? []).slice(0, 3)

  return (
    <div className="grid md:grid-cols-2 gap-4">
      <Card className="p-6">
        <div className="text-sm font-bold text-ink-1 mb-4">Batch Status</div>
        {activeRun ? (
          <div className="space-y-1 text-sm text-ink-2">
            <div>Recipe: {String(activeRun.details.recipe ?? '—')}</div>
            <div>Started: {new Date(activeRun.started_at).toLocaleString()}</div>
            <div>Operator: {activeRun.operator ?? '—'}</div>
          </div>
        ) : (
          <p className="text-ink-3 text-sm">No batch currently in progress.</p>
        )}
      </Card>
      <Card className="p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="text-sm font-bold text-ink-1">Process Runs</div>
          <Link to="/process-runs" className="text-xs text-sky-400 hover:underline">
            Compare Batches →
          </Link>
        </div>
        <TableShell headers={['Run', 'Started', 'Quality']} colSpan={3} isEmpty={recentRuns.length === 0}>
          {recentRuns.map((r) => (
            <TableRow key={r.id}>
              <TableCell className="font-mono text-xs text-ink-3">{r.id.slice(0, 8)}</TableCell>
              <TableCell className="text-ink-2">{new Date(r.started_at).toLocaleDateString()}</TableCell>
              <TableCell className="text-ink-2">{String(r.details.quality_score ?? '—')}</TableCell>
            </TableRow>
          ))}
        </TableShell>
      </Card>
    </div>
  )
}
