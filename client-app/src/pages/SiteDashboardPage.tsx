import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'

import { useCurrentSiteId, useMachineTypes, useSite, useSiteDevices } from '@/hooks/useSiteScope'
import { useLiveAlarmsForSite } from '@/hooks/useLiveAlarms'
import { api } from '@/lib/api'
import { isBatchOriented } from '@/lib/machine-type-meta'
import { Card, KpiCard, SectionHeader } from '@/components/ui/card'
import { StatusBadge, TypeBadge, SeverityBadge } from '@/components/ui/badge'
import { FilterChip } from '@/components/ui/filter-chip'
import { TableShell, TableRow, TableCell } from '@/components/ui/table'

export function SiteDashboardPage() {
  const siteId = useCurrentSiteId()
  const { data: site } = useSite(siteId)
  const { data: devices } = useSiteDevices(siteId)
  const { data: openAlarms } = useLiveAlarmsForSite(siteId)
  const { data: machineTypes } = useMachineTypes()
  const { data: siteKpiBlocks } = useQuery({
    queryKey: ['kpis', 'site', siteId],
    queryFn: () => api.kpis.site(siteId!),
    enabled: !!siteId,
  })

  const [typeFilter, setTypeFilter] = useState<string>('all')

  const typesPresent = useMemo(() => Array.from(new Set((devices ?? []).map((d) => d.machine_type))), [devices])
  const machineTypeName = (key: string) => machineTypes?.find((mt) => mt.key === key)?.name ?? key
  const deviceName = (id: string) => devices?.find((d) => d.id === id)?.name ?? id

  const filteredDevices = (devices ?? []).filter((d) => typeFilter === 'all' || d.machine_type === typeFilter)
  const hasBatchDevice = (devices ?? []).some((d) => isBatchOriented(d.machine_type))
  const activeAlarmCount = openAlarms?.length ?? 0

  if (!siteId) {
    return (
      <p className="text-ink-3">
        No site in your access scope — Region/Org dashboards aren't built in this pass (see frontend-requirements.md's still-open
        items).
      </p>
    )
  }

  return (
    <div className="space-y-10">
      <div>
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-bold text-ink-1 tracking-tight">{site?.name ?? '…'}</h1>
          {typesPresent.map((t) => (
            <TypeBadge key={t} label={machineTypeName(t)} />
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiCard label="Devices" value={devices?.length ?? 0} />
        <KpiCard label="Devices Enabled" value={(devices ?? []).filter((d) => d.enabled).length} accent="sky" />
        <KpiCard label="Active Alarms" value={activeAlarmCount} accent={activeAlarmCount > 0 ? 'red' : 'emerald'} />
      </div>

      {(siteKpiBlocks ?? []).length > 0 && (
        <div>
          <SectionHeader title="Per-Machine-Type KPIs" />
          <div className="grid md:grid-cols-2 gap-4">
            {(siteKpiBlocks ?? []).map((block) => (
              <Card key={block.machineType} className="p-6">
                <div className="text-sm font-bold text-ink-1 mb-4">{machineTypeName(block.machineType)}</div>
                <div className="grid grid-cols-2 gap-4">
                  {block.kpis.map((kpi) => (
                    <div key={kpi.key}>
                      <div className="text-xs text-ink-3">{kpi.label}</div>
                      <div className="text-lg font-bold text-ink-1">
                        {kpi.value}
                        {kpi.unit ?? ''}
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}

      <div>
        <SectionHeader title="Devices" />
        <div className="flex gap-2 mb-4">
          <FilterChip active={typeFilter === 'all'} onClick={() => setTypeFilter('all')}>
            All
          </FilterChip>
          {typesPresent.map((t) => (
            <FilterChip key={t} active={typeFilter === t} onClick={() => setTypeFilter(t)}>
              {machineTypeName(t)}
            </FilterChip>
          ))}
        </div>
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredDevices.map((d) => (
            <Link key={d.id} to={`/devices/${d.id}`}>
              <Card className="p-5 hover:shadow-panel-hover transition h-full">
                <div className="flex items-center justify-between mb-2">
                  <div className="font-semibold text-ink-1">{d.name}</div>
                  <StatusBadge status={d.enabled ? 'running' : 'idle'} />
                </div>
                <TypeBadge label={machineTypeName(d.machine_type)} />
              </Card>
            </Link>
          ))}
          {filteredDevices.length === 0 && <p className="text-ink-3 text-sm">No devices.</p>}
        </div>
      </div>

      {hasBatchDevice && (
        <div className="flex items-center justify-between">
          <SectionHeader title="Process Runs" sub="Batch-oriented devices at this site" />
          <Link to="/process-runs" className="text-sm text-sky-400 hover:underline">
            View all →
          </Link>
        </div>
      )}

      <div>
        <div className="flex items-center justify-between mb-5">
          <SectionHeader title="Alarms" />
          <Link to="/alarms" className="text-sm text-sky-400 hover:underline">
            View all →
          </Link>
        </div>
        <TableShell headers={['Severity', 'Device', 'Message', 'Time']} colSpan={4} isEmpty={activeAlarmCount === 0}>
          {(openAlarms ?? []).slice(0, 6).map((a) => (
            <TableRow key={a.id}>
              <TableCell>
                <SeverityBadge severity={a.severity} />
              </TableCell>
              <TableCell className="font-semibold text-ink-1">{deviceName(a.device_id)}</TableCell>
              <TableCell className="text-ink-2">{a.message}</TableCell>
              <TableCell className="text-ink-3 whitespace-nowrap">{new Date(a.triggered_at).toLocaleString()}</TableCell>
            </TableRow>
          ))}
        </TableShell>
      </div>
    </div>
  )
}
