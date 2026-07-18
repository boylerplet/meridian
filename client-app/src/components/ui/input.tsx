import { cn } from "@/lib/utils"

export function Input({ className, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      className={cn(
        "w-full bg-surface-3 rounded-2xl px-4 py-3 text-sm font-medium text-ink-1 outline-none ring-2 ring-transparent focus:ring-sky-500 transition placeholder:text-ink-3",
        className
      )}
      {...props}
    />
  )
}

export function Label({ className, ...props }: React.ComponentProps<"label">) {
  return <label className={cn("block text-sm font-semibold text-ink-2 mb-2", className)} {...props} />
}
