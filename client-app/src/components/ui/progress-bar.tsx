import { cn } from "@/lib/utils"

const FILL: Record<string, string> = {
  emerald: "bg-emerald-500",
  amber: "bg-amber-500",
  red: "bg-red-500",
  sky: "bg-sky-500",
  slate: "bg-slate-500",
  violet: "bg-violet-500",
}

export function ProgressBar({ pct, color = "emerald" }: { pct: number; color?: keyof typeof FILL }) {
  const clamped = Math.max(0, Math.min(100, pct))
  return (
    <div className="w-full h-1.5 bg-surface-3 rounded-full overflow-hidden">
      <div className={cn("h-full rounded-full", FILL[color])} style={{ width: `${clamped}%` }} />
    </div>
  )
}
