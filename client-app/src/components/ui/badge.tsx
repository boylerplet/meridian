import { cn } from "@/lib/utils"

// Resolved hex per color-family name (mirrors index.css's @theme overrides) —
// needed anywhere a real color value has to reach inline style (glow box-shadows,
// chart series) rather than a Tailwind class.
export const GLOW_HEX = {
  emerald: "#5FDBA0",
  amber: "#FFC24E",
  red: "#FF7B7B",
  sky: "#6396FF",
  slate: "#8B8FA1",
  violet: "#C4A8FF",
} as const

export type GlowColor = keyof typeof GLOW_HEX

export function GlowDot({ color, pulse = false, className }: { color: GlowColor; pulse?: boolean; className?: string }) {
  const hex = GLOW_HEX[color] ?? GLOW_HEX.slate
  return (
    <span
      className={cn("h-1.5 w-1.5 rounded-full shrink-0", pulse && "glow-pulse", className)}
      style={{ background: hex, boxShadow: `0 0 6px 1px ${hex}80` }}
    />
  )
}

export function BadgeLabel({ color, pulse, children }: { color: GlowColor; pulse?: boolean; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2 text-xs font-medium text-ink-2">
      <GlowDot color={color} pulse={pulse} />
      {children}
    </span>
  )
}

// ── Domain status meta — device status / alarm severity / alarm workflow status ──

export type DeviceStatus = "running" | "warning" | "alarm" | "idle"
export const STATUS_META: Record<DeviceStatus, { label: string; color: GlowColor }> = {
  running: { label: "Running", color: "emerald" },
  warning: { label: "Warning", color: "amber" },
  alarm: { label: "Alarm", color: "red" },
  idle: { label: "Idle", color: "slate" },
}
export function StatusBadge({ status }: { status: DeviceStatus }) {
  const m = STATUS_META[status]
  return <BadgeLabel color={m.color} pulse={status === "alarm"}>{m.label}</BadgeLabel>
}

export type AlarmSeverity = "critical" | "warning" | "info"
export const SEVERITY_META: Record<AlarmSeverity, { label: string; color: GlowColor }> = {
  critical: { label: "Critical", color: "red" },
  warning: { label: "Warning", color: "amber" },
  info: { label: "Info", color: "sky" },
}
export function SeverityBadge({ severity }: { severity: AlarmSeverity }) {
  const m = SEVERITY_META[severity]
  return <BadgeLabel color={m.color} pulse={severity === "critical"}>{m.label}</BadgeLabel>
}

export type AlarmStatus = "open" | "acknowledged" | "resolved"
export const ALARM_STATUS_META: Record<AlarmStatus, { label: string; color: GlowColor }> = {
  open: { label: "Open", color: "red" },
  acknowledged: { label: "Acknowledged", color: "amber" },
  resolved: { label: "Resolved", color: "slate" },
}
export function AlarmStatusBadge({ status }: { status: AlarmStatus }) {
  const m = ALARM_STATUS_META[status]
  return <BadgeLabel color={m.color}>{m.label}</BadgeLabel>
}

export function TypeBadge({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-surface-3 text-ink-2">
      {label}
    </span>
  )
}

export function severityColor(sev: "normal" | "warning" | "critical" | "offline"): string {
  return { normal: GLOW_HEX.emerald, warning: GLOW_HEX.amber, critical: GLOW_HEX.red, offline: GLOW_HEX.slate }[sev] ?? GLOW_HEX.emerald
}
