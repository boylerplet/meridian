import { mergeProps } from "@base-ui/react/merge-props"
import { useRender } from "@base-ui/react/use-render"

import { cn } from "@/lib/utils"

const VARIANT: Record<string, string> = {
  default: "text-white",
  secondary: "bg-surface-3 text-ink-2",
  destructive: "bg-red-500/10 text-red-400",
  outline: "border border-white/10 text-ink-2",
}

export type BadgeVariant = keyof typeof VARIANT

function Badge({
  className,
  variant = "default",
  render,
  style,
  ...props
}: useRender.ComponentProps<"span"> & { variant?: BadgeVariant }) {
  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(
      {
        className: cn(
          "inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 rounded-3xl px-2 py-0.5 text-xs font-medium whitespace-nowrap",
          VARIANT[variant],
          className
        ),
        style: variant === "default" ? { background: "#6396FF", ...(style as object) } : style,
      },
      props
    ),
    render,
    state: { slot: "badge", variant },
  })
}

export { Badge }
