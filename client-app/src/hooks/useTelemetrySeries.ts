import { useQuery } from '@tanstack/react-query'

import { api } from '@/lib/api'
import { rangeFor } from '@/lib/resolution'
import type { Resolution } from '@/lib/types'

export function useTelemetrySeries(deviceId: string | undefined, metric: string | undefined, resolution: Resolution) {
  const { from, to } = rangeFor(resolution)
  return useQuery({
    queryKey: ['telemetry', 'series', deviceId, metric, resolution],
    queryFn: () => api.telemetry.series(deviceId!, { metric: metric!, from, to, resolution }),
    enabled: !!deviceId && !!metric,
  })
}
