import { cn } from "@/lib/utils"

export function Table({ className, ...props }: React.ComponentProps<"table">) {
  return (
    <div className="overflow-x-auto">
      <table className={cn("w-full text-sm", className)} {...props} />
    </div>
  )
}

export function TableHeader({ className, ...props }: React.ComponentProps<"thead">) {
  return <thead className={className} {...props} />
}

export function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  return <tbody className={cn("divide-y divide-white/[0.06]", className)} {...props} />
}

export function TableRow({ className, ...props }: React.ComponentProps<"tr">) {
  return <tr className={cn("hover:bg-surface-3/60 transition", className)} {...props} />
}

export function TableHead({ className, ...props }: React.ComponentProps<"th">) {
  return (
    <th
      className={cn(
        "py-4 px-5 first:pl-7 last:pr-7 text-left text-xs font-semibold text-ink-3 uppercase tracking-wide",
        className
      )}
      {...props}
    />
  )
}

export function TableCell({ className, ...props }: React.ComponentProps<"td">) {
  return <td className={cn("py-4 px-5 first:pl-7 last:pr-7", className)} {...props} />
}

/** Full table shell — headers + rows, with a centered empty-state row when there's nothing to show. */
export function TableShell({
  headers,
  children,
  colSpan,
  isEmpty,
  emptyLabel = "Nothing to show",
}: {
  headers: React.ReactNode[]
  children: React.ReactNode
  colSpan: number
  isEmpty: boolean
  emptyLabel?: string
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          {headers.map((h, i) => (
            <TableHead key={i}>{h}</TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {isEmpty ? (
          <TableRow className="hover:bg-transparent">
            <TableCell colSpan={colSpan} className="py-8 text-center text-ink-3">
              {emptyLabel}
            </TableCell>
          </TableRow>
        ) : (
          children
        )}
      </TableBody>
    </Table>
  )
}
