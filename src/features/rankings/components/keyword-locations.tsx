"use client"

import { MapPin } from "@/components/icons"
import Link from "next/link"
import { useState, useTransition } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { formatNumber } from "@/lib/format"
import { cn } from "@/lib/utils"
import { setKeywordLocations } from "../market-actions"
import type { TrackedKeyword } from "../queries"

/** What the Rankings tab needs to know about the client's search locations. */
export type LocationsContext = {
  clientId: string
  markets: { id: string; slug: string; label: string; short: string; isHome: boolean }[]
  /** The location shown. */
  activeId: string
  /** keyword id → the location ids it's checked in. */
  keywordMarkets: Record<string, string[]>
  canManage: boolean
}

/** Chips under the section tabs; shown only with two or more locations. */
export function MarketSwitcher({
  ctx,
  baseHref,
  tab = "keywords",
}: {
  ctx: LocationsContext
  baseHref: string
  tab?: "keywords" | "now" | "research"
}) {
  return (
    <nav aria-label="Search location" className="flex flex-wrap items-center gap-1.5">
      <MapPin className="mr-1 size-4 text-muted-foreground" aria-hidden />
      {ctx.markets.map((m) => {
        const active = m.id === ctx.activeId
        return (
          <Link
            key={m.id}
            href={m.isHome ? `${baseHref}?tab=${tab}` : `${baseHref}?tab=${tab}&market=${m.slug}`}
            scroll={false}
            aria-current={active ? "page" : undefined}
            title={m.label}
            className={cn(
              "inline-flex h-7 items-center rounded-full border px-3 text-[13px] transition-colors",
              active
                ? "border-brand bg-brand-soft font-medium text-brand"
                : "bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            {m.short}
            {m.isHome && <span className="ml-1 text-xs opacity-70">(home)</span>}
          </Link>
        )
      })}
    </nav>
  )
}

/** In the keyword sheet: where this keyword is checked. */
export function KeywordLocations({ ctx, keywordId }: { ctx: LocationsContext; keywordId: string }) {
  const saved = ctx.keywordMarkets[keywordId] ?? []
  const [picked, setPicked] = useState<string[]>(saved)
  const [pending, startTransition] = useTransition()
  const dirty = [...picked].sort().join() !== [...saved].sort().join()

  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">Checked in</h3>
      <div className="flex flex-col gap-1.5">
        {ctx.markets.map((m) => (
          <Label key={m.id} className="flex items-center gap-2 font-normal">
            <Checkbox
              checked={picked.includes(m.id)}
              disabled={!ctx.canManage || pending}
              onCheckedChange={(v) =>
                setPicked((list) => (v ? [...new Set([...list, m.id])] : list.filter((x) => x !== m.id)))
              }
            />
            {m.label}
            {m.isHome && <span className="text-xs text-muted-foreground">home</span>}
          </Label>
        ))}
      </div>
      {ctx.canManage && (
        <div className="flex items-center gap-3">
          <Button
            size="sm"
            variant="outline"
            disabled={!dirty || pending || picked.length === 0}
            onClick={() =>
              startTransition(async () => {
                const r = await setKeywordLocations(ctx.clientId, [keywordId], picked, "set")
                if (!r.ok) return void toast.error(r.error)
                toast.success("Saved. New locations are checked in a few minutes.")
              })
            }
          >
            Save
          </Button>
          {picked.length === 0 && <span className="text-[13px] text-danger">Keep at least one location.</span>}
        </div>
      )}
    </section>
  )
}

/** Under the table: tracked keywords that aren't checked in the location shown. */
export function NotCheckedHere({ ctx, keywords }: { ctx: LocationsContext; keywords: TrackedKeyword[] }) {
  const [pending, startTransition] = useTransition()
  const market = ctx.markets.find((m) => m.id === ctx.activeId)
  if (!keywords.length || !market) return null

  const add = (ids: string[]) =>
    startTransition(async () => {
      const r = await setKeywordLocations(ctx.clientId, ids, [market.id], "add")
      if (!r.ok) return void toast.error(r.error)
      toast.success(`Checking ${ids.length === 1 ? "it" : `${formatNumber(ids.length)} keywords`} in ${market.short} in a few minutes.`)
    })

  return (
    <section aria-labelledby="not-here" className="flex flex-col gap-2 rounded-lg border border-dashed p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="not-here" className="text-sm font-medium">
          Not checked in {market.short} ({formatNumber(keywords.length)})
        </h3>
        {ctx.canManage && keywords.length > 1 && (
          <Button size="sm" variant="outline" disabled={pending} onClick={() => add(keywords.map((k) => k.id))}>
            Check all of them here
          </Button>
        )}
      </div>
      <ul className="flex flex-col divide-y text-sm">
        {keywords.map((k) => (
          <li key={k.id} className="flex items-center justify-between gap-3 py-1.5">
            <span className="text-muted-foreground">{k.phrase}</span>
            {ctx.canManage && (
              <Button size="sm" variant="ghost" disabled={pending} onClick={() => add([k.id])}>
                Check here
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
