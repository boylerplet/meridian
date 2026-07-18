import { cn } from "@/lib/utils"

export function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "px-4 py-2 text-xs font-semibold rounded-full transition",
        active ? "bg-sky-500 text-white" : "bg-surface-2 text-ink-2 hover:bg-surface-3"
      )}
    >
      {children}
    </button>
  )
}
