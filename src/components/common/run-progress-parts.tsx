"use client"

import { Check } from "@/components/icons"
import { useEffect, useState } from "react"

import { cn } from "@/lib/utils"

/**
 * Pieces shared by the "run in progress" panels (Backlinks search, Rankings scan), so every
 * long job reads the same way: a stage stepper, a sweeping bar and how long it has been going.
 */

/** One stage's mark in a stepper: a violet check when done, a ringed dot when current. */
export function StageMark({ state }: { state: "done" | "current" | "next" }) {
  if (state === "done")
    return (
      <span
        className="flex size-4 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"
        aria-hidden
      >
        <Check className="size-2.5" strokeWidth={3} />
      </span>
    )
  return (
    <span
      className={cn(
        "flex size-4 shrink-0 items-center justify-center rounded-full border transition-colors",
        state === "current" ? "border-primary bg-brand-soft" : "border-input bg-card",
      )}
      aria-hidden
    >
      {state === "current" && <span className="size-1.5 rounded-full bg-primary" />}
    </span>
  )
}

/**
 * A soft violet segment sweeping across its (relatively positioned, rounded) parent while
 * work has no count; a static tint instead with reduced motion. Decorative only.
 */
export function ProgressSweep() {
  return (
    <span className="pointer-events-none absolute inset-0 overflow-hidden rounded-full" aria-hidden>
      <span className="absolute inset-y-0 left-0 hidden w-1/3 rounded-full bg-primary/70 motion-safe:block motion-safe:animate-progress-sweep" />
      <span className="absolute inset-0 hidden bg-primary/25 motion-reduce:block" />
    </span>
  )
}

/** "Running 3 min", refreshed every 15 s; only on the client so the server render stays static. */
export function useElapsed(startedAt: string | null) {
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => {
    if (!startedAt) return
    const update = () => setNow(Date.now())
    update()
    const timer = window.setInterval(update, 15_000)
    return () => window.clearInterval(timer)
  }, [startedAt])
  if (!startedAt || now === null) return null
  const mins = Math.floor((now - new Date(startedAt).getTime()) / 60_000)
  if (mins < 1) return "Started just now"
  if (mins < 60) return `Running ${mins} min`
  return `Running ${Math.floor(mins / 60)} h ${mins % 60} min`
}
