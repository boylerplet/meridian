import { Button as ButtonPrimitive } from "@base-ui/react/button"

import { cn } from "@/lib/utils"

const VARIANT: Record<string, string> = {
  default: "text-white hover:opacity-90",
  outline: "border border-white/10 bg-transparent text-ink-2 hover:bg-surface-3 hover:text-ink-1",
  secondary: "bg-surface-3 text-ink-1 hover:bg-surface-3/80",
  ghost: "hover:bg-surface-3 text-ink-2 hover:text-ink-1",
  destructive: "bg-red-500/10 text-red-400 hover:bg-red-500/20",
  link: "text-sky-400 underline-offset-4 hover:underline",
}

const SIZE: Record<string, string> = {
  default: "h-9 gap-1.5 px-4 text-sm",
  sm: "h-8 gap-1 px-3 text-xs",
  lg: "h-10 gap-1.5 px-5 text-sm",
  icon: "size-9",
}

export type ButtonVariant = keyof typeof VARIANT
export type ButtonSize = keyof typeof SIZE

function Button({
  className,
  variant = "default",
  size = "default",
  style,
  ...props
}: ButtonPrimitive.Props & { variant?: ButtonVariant; size?: ButtonSize }) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-2xl font-bold whitespace-nowrap transition outline-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        VARIANT[variant],
        SIZE[size],
        className
      )}
      style={variant === "default" ? { background: "#6396FF", ...style } : style}
      {...props}
    />
  )
}

export { Button }
