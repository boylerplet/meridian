import { cn } from "@/lib/utils"
import { GLOW_HEX, type GlowColor } from "@/components/ui/badge"

export function Card({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("bg-surface-2 rounded-3xl shadow-panel", className)}>{children}</div>
}

export function SectionHeader({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="mb-5">
      <h2 className="text-lg font-bold text-ink-1 tracking-tight">{title}</h2>
      {sub && <p className="text-sm font-medium text-ink-3 mt-1">{sub}</p>}
    </div>
  )
}

export function KpiCard({
  label,
  value,
  sub,
  accent,
}: {
  label: string
  value: React.ReactNode
  sub?: React.ReactNode
  accent?: GlowColor
}) {
  // A tinted card, not just colored text, is what actually makes the important
  // number pop out of a grid at a glance — a wash of the accent hue behind the
  // number, not a hard fill.
  const wash = accent ? { background: `linear-gradient(155deg, ${GLOW_HEX[accent]}22, #2D303F 55%)` } : undefined
  const accentClass: Record<GlowColor, string> = {
    emerald: "text-emerald-400",
    amber: "text-amber-400",
    red: "text-red-400",
    sky: "text-sky-400",
    slate: "text-slate-400",
    violet: "text-violet-400",
  }
  return (
    <div className="rounded-2xl shadow-panel p-7 bg-surface-2" style={wash}>
      <div className="text-xs font-semibold text-ink-3 uppercase tracking-wide">{label}</div>
      <div className={cn("text-4xl font-bold tracking-tight mt-3", accent ? accentClass[accent] : "text-ink-1")}>{value}</div>
      {sub != null && <div className="text-xs font-medium text-ink-3 mt-1.5">{sub}</div>}
    </div>
  )
}
