"use client"

import { ArrowUpRight, ChevronDown, Plus, Search, TriangleAlert } from "@/components/icons"
import Link from "next/link"
import { useMemo, useState, useTransition } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { formatNumber } from "@/lib/format"
import { cn } from "@/lib/utils"
import { Strength } from "../../components/bits"
import { ListFilter, RelevanceTag } from "../../components/table-parts"
import { Chip, LinkTag, PricingTag } from "../../manual/components/bits"
import { CATEGORY_LABELS } from "../../manual/constants"
import type { Match } from "../../manual/match"
import { addWeeklyFromCatalog } from "../actions"
import { MAX_WEEKLY_PICK, POST_TYPE_LABELS, type PostSiteStatus, type PostType } from "../constants"
import { spaceProblem } from "../space"

const TAKEN: Record<PostSiteStatus, string> = {
  active: "In My sites",
  paused: "Paused in My sites",
  suggested: "Waiting for review in a search",
  more: "Waiting for review in a search",
  rejected: "Rejected for this client before",
  hidden: "Hidden for this client",
}

/** Manual Search → Weekly → Add from catalog: the agency's weekly sites that fit this client's setup. */
export function WeeklyCatalog({
  clientId,
  clientName,
  rows,
  taken,
  addHref,
  canWork,
}: {
  clientId: string
  clientName: string
  /** The most related first; `fit` is what the relevance will be once it's added. */
  rows: { match: Match; fit: number }[]
  /** Site → its state for this client, for sites already saved as a whole. */
  taken: Record<string, PostSiteStatus>
  /** Add by hand, for the big sites that need a topic place; the site's host is added to it. */
  addHref: string
  canWork: boolean
}) {
  const [q, setQ] = useState("")
  const [scope, setScope] = useState<"fits" | "all">("fits")
  const [type, setType] = useState<PostType | "all">("all")
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [openRow, setOpenRow] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  const types = useMemo(() => [...new Set(rows.flatMap((r) => r.match.site.postTypes))].sort(), [rows])
  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return rows.filter(
      ({ match: m }) =>
        (scope === "all" || m.fits) &&
        (type === "all" || m.site.postTypes.includes(type)) &&
        (!needle || `${m.site.name} ${m.site.host} ${m.site.industries.join(" ")}`.toLowerCase().includes(needle)),
    )
  }, [rows, q, scope, type])

  // "active" and "paused" are done; one waiting in a search is approved by adding it.
  const locked = (host: string) => Boolean(taken[host]) && taken[host] !== "suggested" && taken[host] !== "more"

  function toggle(id: string, on: boolean) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })
  }

  function add() {
    startTransition(async () => {
      const r = await addWeeklyFromCatalog(clientId, [...selected])
      if (!r.ok) {
        toast.error(r.error)
        return
      }
      const n = r.data.added
      toast.success(`Added ${formatNumber(n)} ${n === 1 ? "site" : "sites"} to My sites.`)
      if (r.data.refused.length) toast.warning(r.data.refused.map((x) => `${x.name}: ${x.why}`).join(" "))
      setSelected(new Set())
    })
  }

  return (
    <section className="flex flex-col gap-3" aria-label="Add from the catalog">
      <p className="max-w-[72ch] text-sm text-muted-foreground">
        The agency&apos;s list of sites a client can post on again and again, matched to {clientName}&apos;s topics,
        places, buyers, kinds of site and words to leave out.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-xs">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Find a site"
            className="h-8 pl-8"
            aria-label="Find a site in the catalog"
          />
        </div>
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          value={scope}
          onValueChange={(v) => v && setScope(v as typeof scope)}
          aria-label="Which sites"
        >
          <ToggleGroupItem value="fits">
            Fits this client{" "}
            <span className="text-muted-foreground tabular-nums">{rows.filter((r) => r.match.fits).length}</span>
          </ToggleGroupItem>
          <ToggleGroupItem value="all">
            Every site <span className="text-muted-foreground tabular-nums">{rows.length}</span>
          </ToggleGroupItem>
        </ToggleGroup>
        <ListFilter
          label="What to post"
          every="Every kind of post"
          value={type}
          options={types.map((t) => ({ value: t, label: POST_TYPE_LABELS[t] }))}
          onChange={setType}
          className="w-48"
        />
        {canWork && (
          <Button className="ml-auto" onClick={add} disabled={pending || selected.size === 0}>
            <Plus /> {pending ? "Adding…" : selected.size ? `Add ${selected.size} to My sites` : "Add to My sites"}
          </Button>
        )}
      </div>

      {visible.length === 0 ? (
        <div className="flex flex-col items-start gap-1 rounded-lg border border-dashed p-5 text-sm">
          <p className="font-medium">{rows.length === 0 ? "No weekly sites in the catalog yet" : "No sites match"}</p>
          <p className="max-w-[68ch] text-muted-foreground">
            {rows.length === 0
              ? "A manager marks catalog sites as Weekly on the catalog page. Until then, add a site by hand."
              : "Clear the filters, look at every site, or add one by hand."}
          </p>
        </div>
      ) : (
        <ul className="divide-y rounded-lg border bg-card">
          {visible.map(({ match: m, fit }) => {
            const s = m.site
            const needsPlace = spaceProblem(`https://${s.host}`) !== null
            const state = taken[s.host]
            const can = canWork && !needsPlace && !locked(s.host)
            const more = Boolean(s.howTo || s.rulesNote || s.notes)
            const expanded = openRow === s.id
            const start = s.submitUrl || s.homeUrl
            return (
              <li key={s.id} className={cn("flex gap-3 px-4 py-3 text-sm", locked(s.host) && "bg-muted/40")}>
                <Checkbox
                  className="mt-0.5"
                  checked={selected.has(s.id)}
                  disabled={!can || (!selected.has(s.id) && selected.size >= MAX_WEEKLY_PICK)}
                  onCheckedChange={(v) => toggle(s.id, v === true)}
                  aria-label={`Add ${s.name}`}
                />
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-medium">{s.name}</span>
                    {start ? (
                      <a
                        href={start}
                        target="_blank"
                        rel="noopener noreferrer nofollow"
                        className="inline-flex items-center gap-0.5 text-xs text-muted-foreground hover:text-foreground hover:underline"
                      >
                        {s.host} <ArrowUpRight className="size-3" aria-hidden />
                      </a>
                    ) : (
                      <span className="text-xs text-muted-foreground">{s.host}</span>
                    )}
                    {state && <span className="text-xs text-muted-foreground">· {TAKEN[state]}</span>}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <RelevanceTag fit={fit} />
                    {s.postTypes.map((t) => (
                      <Chip key={t}>{POST_TYPE_LABELS[t]}</Chip>
                    ))}
                    <PricingTag pricing={s.pricing} note={s.priceNote} />
                    <LinkTag kind={s.typicalLink} />
                    {s.authority !== null && (
                      <Strength place={{ authority: s.authority, authorityStatus: s.authorityStatus }} className="text-xs" />
                    )}
                    {!m.fits && m.misfit && <Chip tone="warning">{m.misfit}</Chip>}
                  </div>
                  {s.warnings && (
                    <p className="flex items-start gap-1 text-xs text-warning">
                      <TriangleAlert className="mt-px size-3 shrink-0" aria-hidden /> {s.warnings}
                    </p>
                  )}
                  {more && (
                    <button
                      type="button"
                      onClick={() => setOpenRow(expanded ? null : s.id)}
                      className="inline-flex w-fit items-center gap-1 text-left text-xs text-muted-foreground hover:text-foreground"
                      aria-expanded={expanded}
                    >
                      <ChevronDown className={cn("size-3 transition-transform", expanded && "rotate-180")} aria-hidden />
                      Rules and how to post · {CATEGORY_LABELS[s.category]}
                    </button>
                  )}
                  {expanded && (
                    <div className="flex max-w-[72ch] flex-col gap-1.5 text-[13px]">
                      {s.rulesNote && <p>{s.rulesNote}</p>}
                      {s.howTo && <p className="whitespace-pre-line">{s.howTo}</p>}
                      {s.notes && <p className="text-muted-foreground">{s.notes}</p>}
                      {s.rulesUrl && (
                        <a
                          href={s.rulesUrl}
                          target="_blank"
                          rel="noopener noreferrer nofollow"
                          className="w-fit text-brand hover:underline"
                        >
                          Read the site&apos;s rules
                        </a>
                      )}
                    </div>
                  )}
                </div>
                {needsPlace && canWork && (
                  <Button asChild size="sm" variant="outline" className="shrink-0">
                    <Link href={`${addHref}&on=${encodeURIComponent(s.host)}`}>Choose a place</Link>
                  </Button>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
