import { useState } from 'react'

import { useAuth } from '@/context/AuthContext'
import { useCurrentSiteId, useSiteDevices } from '@/hooks/useSiteScope'
import { api, apiErrorMessage } from '@/lib/api'
import { SectionHeader } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Input, Label } from '@/components/ui/input'
import { Button } from '@/components/ui/button'

function yesterday(): string {
  const d = new Date()
  d.setDate(d.getDate() - 1)
  return d.toISOString().slice(0, 10)
}

export function ReportsPage() {
  const { user } = useAuth()
  const siteId = useCurrentSiteId()
  const { data: devices } = useSiteDevices(siteId)

  const [deviceId, setDeviceId] = useState('')
  const [date, setDate] = useState(yesterday())
  const [error, setError] = useState<string | null>(null)
  const [downloading, setDownloading] = useState(false)
  const [recent, setRecent] = useState<{ device: string; date: string; time: string }[]>([])

  // frontend-requirements.md: Site Manager and above, not Operator. Note: the
  // backend export endpoints have no @Roles guard today (see plan) — this is
  // currently a frontend-only restriction, not backend-enforced.
  if (user?.role === 'operator') {
    return <p className="text-ink-3">Reports export isn't available for the Operator role.</p>
  }

  async function handleDownload() {
    setError(null)
    if (!deviceId) {
      setError('Pick a device.')
      return
    }
    setDownloading(true)
    try {
      const csv = await api.reports.exportDevice(deviceId, date)
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${deviceId}-${date}.csv`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
      const deviceName = devices?.find((d) => d.id === deviceId)?.name ?? deviceId
      setRecent((prev) => [{ device: deviceName, date, time: new Date().toLocaleTimeString() }, ...prev])
    } catch (err) {
      setError(apiErrorMessage(err))
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="space-y-6 max-w-xl">
      <SectionHeader title="Reports" sub="One device, one date, full raw telemetry for that day, as CSV." />
      <div className="space-y-4">
        <div>
          <Label>Device</Label>
          <Select value={deviceId} onValueChange={(v) => v && setDeviceId(v)}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Select a device" />
            </SelectTrigger>
            <SelectContent>
              {(devices ?? []).map((d) => (
                <SelectItem key={d.id} value={d.id}>
                  {d.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label htmlFor="date">Date</Label>
          <Input id="date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        {error && <p className="text-sm text-red-400">{error}</p>}
        <Button onClick={handleDownload} disabled={downloading}>
          {downloading ? 'Preparing…' : 'Download CSV'}
        </Button>
      </div>

      {recent.length > 0 && (
        <div>
          <div className="text-xs font-semibold text-ink-3 uppercase mb-2">Recent Exports</div>
          <ul className="text-sm text-ink-2 space-y-1">
            {recent.map((r, i) => (
              <li key={i}>
                {r.device} — {r.date} ({r.time})
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
