import type { EChartsOption } from "echarts"

import { useECharts } from "@/components/chart/useECharts"
import { cn } from "@/lib/utils"

export function Chart({ option, className }: { option: EChartsOption; className?: string }) {
  const ref = useECharts(option)
  return <div ref={ref} className={cn("w-full h-full", className)} />
}
