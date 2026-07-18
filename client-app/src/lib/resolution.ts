import type { Resolution } from '@/lib/types'

// Standardized ladder tied to zoom level (frontend-requirements.md) —
// series-query.dto.ts's enum is the source of truth for the values themselves;
// these are just reasonable default lookback windows per bucket.
export const RESOLUTION_PRESETS: Record<Resolution, { label: string; rangeMs: number }> = {
  raw: { label: 'Raw', rangeMs: 6 * 60 * 60 * 1000 },
  '5min': { label: '5 min', rangeMs: 2 * 24 * 60 * 60 * 1000 },
  hourly: { label: 'Hourly', rangeMs: 30 * 24 * 60 * 60 * 1000 },
  daily: { label: 'Daily', rangeMs: 180 * 24 * 60 * 60 * 1000 },
}

export function rangeFor(resolution: Resolution): { from: string; to: string } {
  const to = new Date()
  const from = new Date(to.getTime() - RESOLUTION_PRESETS[resolution].rangeMs)
  return { from: from.toISOString(), to: to.toISOString() }
}
