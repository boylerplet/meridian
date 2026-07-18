import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'

import { api, apiErrorMessage } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { useCurrentSiteId, useSiteDevices } from '@/hooks/useSiteScope'
import { SectionHeader } from '@/components/ui/card'
import { SeverityBadge, AlarmStatusBadge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { TableShell, TableRow, TableCell } from '@/components/ui/table'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import type { Alarm } from '@/lib/types'

const ACK_ROLES = new Set(['platform_admin', 'org_admin', 'regional_manager', 'site_manager'])

export function AlarmsPage() {
  const { user } = useAuth()
  const siteId = useCurrentSiteId()
  const { data: devices } = useSiteDevices(siteId)
  const queryClient = useQueryClient()

  const [severity, setSeverity] = useState('all')
  const [status, setStatus] = useState('all')
  const [deviceId, setDeviceId] = useState('all')
  const [selected, setSelected] = useState<Alarm | null>(null)
  const [error, setError] = useState<string | null>(null)

  const { data: alarms } = useQuery({
    queryKey: ['alarms', 'site', siteId, severity, status, deviceId],
    queryFn: () =>
      api.alarms.listForSite(siteId!, {
        severity: severity === 'all' ? undefined : severity,
        status: status === 'all' ? undefined : status,
        deviceId: deviceId === 'all' ? undefined : deviceId,
      }),
    enabled: !!siteId,
  })

  const deviceName = (id: string) => devices?.find((d) => d.id === id)?.name ?? id
  const canAck = user ? ACK_ROLES.has(user.role) : false

  async function acknowledge(alarm: Alarm) {
    setError(null)
    try {
      await api.alarms.acknowledge(alarm.id)
      queryClient.invalidateQueries({ queryKey: ['alarms'] })
    } catch (err) {
      setError(apiErrorMessage(err))
    }
  }

  if (!siteId) return <p className="text-ink-3">No site in your access scope.</p>

  return (
    <div className="space-y-6">
      <SectionHeader title="Alarms" />
      <div className="flex flex-wrap gap-3">
        <Select value={severity} onValueChange={(v) => v && setSeverity(v)}>
          <SelectTrigger>
            <SelectValue placeholder="Severity" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All severities</SelectItem>
            <SelectItem value="critical">Critical</SelectItem>
            <SelectItem value="warning">Warning</SelectItem>
            <SelectItem value="info">Info</SelectItem>
          </SelectContent>
        </Select>
        <Select value={status} onValueChange={(v) => v && setStatus(v)}>
          <SelectTrigger>
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="open">Open</SelectItem>
            <SelectItem value="acknowledged">Acknowledged</SelectItem>
            <SelectItem value="resolved">Resolved</SelectItem>
          </SelectContent>
        </Select>
        <Select value={deviceId} onValueChange={(v) => v && setDeviceId(v)}>
          <SelectTrigger>
            <SelectValue placeholder="Device" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All devices</SelectItem>
            {(devices ?? []).map((d) => (
              <SelectItem key={d.id} value={d.id}>
                {d.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {error && <p className="text-sm text-red-400">{error}</p>}

      <TableShell headers={['Severity', 'Device', 'Message', 'Time', 'Status', '']} colSpan={6} isEmpty={(alarms ?? []).length === 0}>
        {(alarms ?? []).map((a) => (
          <TableRow key={a.id} className="cursor-pointer" onClick={() => setSelected(a)}>
            <TableCell>
              <SeverityBadge severity={a.severity} />
            </TableCell>
            <TableCell className="font-semibold text-ink-1">{deviceName(a.device_id)}</TableCell>
            <TableCell className="text-ink-2 max-w-md truncate">{a.message}</TableCell>
            <TableCell className="text-ink-3 whitespace-nowrap">{new Date(a.triggered_at).toLocaleString()}</TableCell>
            <TableCell>
              <AlarmStatusBadge status={a.status} />
            </TableCell>
            <TableCell onClick={(e) => e.stopPropagation()}>
              {a.status === 'open' && canAck && (
                <Button size="sm" variant="secondary" onClick={() => acknowledge(a)}>
                  Acknowledge
                </Button>
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableShell>

      <Dialog open={!!selected} onOpenChange={(open: boolean) => !open && setSelected(null)}>
        {selected && (
          <DialogContent>
            <div className="p-6 space-y-4">
              <DialogTitle>Alarm detail</DialogTitle>
              <div className="flex items-center gap-3">
                <SeverityBadge severity={selected.severity} />
                <AlarmStatusBadge status={selected.status} />
              </div>
              <div className="text-sm text-ink-2">{selected.message}</div>
              <div className="text-xs text-ink-3">
                {deviceName(selected.device_id)} · {new Date(selected.triggered_at).toLocaleString()}
              </div>
              {selected.metric_snapshot && (
                <div>
                  <div className="text-xs font-semibold text-ink-3 uppercase mb-2">Telemetry Snapshot at Trigger</div>
                  <pre className="text-xs text-ink-2 bg-surface-3 rounded-xl p-3 overflow-x-auto">
                    {JSON.stringify(selected.metric_snapshot, null, 2)}
                  </pre>
                </div>
              )}
              <div>
                <div className="text-xs font-semibold text-ink-3 uppercase mb-2">History</div>
                <ul className="text-sm text-ink-2 space-y-1">
                  <li>Raised — {new Date(selected.triggered_at).toLocaleString()}</li>
                  {selected.acknowledged_at && <li>Acknowledged — {new Date(selected.acknowledged_at).toLocaleString()}</li>}
                  {selected.resolved_at && <li>Resolved — {new Date(selected.resolved_at).toLocaleString()}</li>}
                </ul>
              </div>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </div>
  )
}
