import { useQuery } from '@tanstack/react-query'

import { api } from '@/lib/api'

const POLL_MS = 15_000

/**
 * Polling stand-in for real-time alarm push. main-api's SSE is explicitly
 * deferred until the alarm evaluation engine lands (main-api-requirements.md)
 * — this hook is the one place that'll change when SSE ships, not every
 * page that shows alarms.
 */
export function useLiveAlarmsForSite(siteId: string | undefined) {
  return useQuery({
    queryKey: ['alarms', 'site', siteId],
    queryFn: () => api.alarms.listForSite(siteId!, { status: 'open' }),
    enabled: !!siteId,
    refetchInterval: POLL_MS,
  })
}

export function useLiveAlarmsForDevice(deviceId: string | undefined) {
  return useQuery({
    queryKey: ['alarms', 'device', deviceId],
    queryFn: () => api.alarms.listForDevice(deviceId!),
    enabled: !!deviceId,
    refetchInterval: POLL_MS,
  })
}
