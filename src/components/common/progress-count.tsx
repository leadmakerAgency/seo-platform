import { formatNumber } from "@/lib/format"
import { cn } from "@/lib/utils"

export const Dash = () => <span className="text-muted-foreground/60">–</span>

/** "2 of 4" with a thin line; plain count when there is no target. For table cells. */
export function ProgressCount({ done, target, warn = false }: { done: number; target: number; warn?: boolean }) {
  if (!target) return done ? <span className="tabular-nums">{formatNumber(done)}</span> : <Dash />
  const met = done >= target
  return (
    <span className="flex w-[110px] flex-col gap-1">
      <span className="tabular-nums">
        <span className={cn("font-medium", met ? "text-success" : warn && "text-warning")}>{formatNumber(done)}</span>
        <span className="text-muted-foreground"> of {formatNumber(target)}</span>
      </span>
      <span
        className="h-1 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-label={`${done} of ${target}`}
        aria-valuemin={0}
        aria-valuemax={target}
        aria-valuenow={Math.max(0, Math.min(done, target))}
      >
        <span className="block h-full bg-success-dot" style={{ width: `${Math.max(0, Math.min(100, (done / target) * 100))}%` }} />
      </span>
    </span>
  )
}
