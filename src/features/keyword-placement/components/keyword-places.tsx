"use client"

import Link from "next/link"
import { useEffect, useState } from "react"

import { StatusTag } from "@/components/common/status"
import { ArrowUpRight, Check, Target } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { STATUS_META, type ContentStatus } from "@/features/content/constants"
import { displayUrl } from "@/lib/format"
import type { Zone } from "@/lib/keyword-match/zones"
import { cn } from "@/lib/utils"
import { loadKeywordPlaces } from "../actions"
import type { KeywordPlacement, KeywordPlaces as Places, Target as TargetPage } from "../types"
import { ISSUE, type PlacementIssue } from "../warnings"
import { PageStateTag, ZoneTags } from "./bits"
import { TargetPicker } from "./target-picker"

const SHOWN = 8

/** "Where it appears" in a keyword's panel (plan section 6b): target page, then every place. */
export function KeywordPlaces({
  clientId,
  keywordId,
  placement,
  ready,
  issues,
  rankingUrl,
  canManage,
  contentHref,
}: {
  clientId: string
  keywordId: string
  placement: KeywordPlacement
  /** At least one page of the site has been read. */
  ready: boolean
  issues: PlacementIssue[]
  rankingUrl: string | null
  canManage: boolean
  /** The client's Content page, for links to articles. */
  contentHref: string
}) {
  const [places, setPlaces] = useState<Places | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [all, setAll] = useState(false)
  useEffect(() => {
    let stale = false
    void loadKeywordPlaces(keywordId).then((r) => {
      if (stale) return
      if (r.ok) setPlaces(r.data!)
      else setError(r.error)
    })
    return () => {
      stale = true
    }
  }, [keywordId])

  const t = placement.target
  const warn = issues.filter((i) => i !== "no_target" && i !== "not_on_site")
  const pages = places?.pages ?? []
  const shown = all ? pages : pages.slice(0, SHOWN)

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <h3 className="text-sm font-semibold">Where it appears</h3>
        <p className="text-xs text-muted-foreground">On the client&apos;s site and in articles written here.</p>
      </div>

      {warn.map((i) => (
        <div
          key={i}
          className={cn(
            "flex flex-col gap-1 rounded-lg border p-3 text-[13px]",
            ISSUE[i].tone === "danger" ? "border-danger/30 bg-danger-soft" : "border-warning/30 bg-warning-soft",
          )}
        >
          <p className="font-medium">{ISSUE[i].label}</p>
          <p>{ISSUE[i].help}</p>
          {i === "other_ranks" && rankingUrl && <p className="break-all">Ranking now: {displayUrl(rankingUrl)}</p>}
          {i === "competing" && (
            <ul className="flex list-disc flex-col pl-4">
              {placement.competing.map((c) => (
                <li key={c.page_id}>
                  <a href={c.url} target="_blank" rel="noreferrer" className="underline-offset-2 hover:underline">
                    {c.title}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}

      <div className="flex flex-col gap-2 rounded-lg border p-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Target className="size-3.5" aria-hidden />
            Target page
          </span>
          {t ? (
            <TargetName target={t} contentHref={contentHref} />
          ) : (
            <span className="text-sm text-muted-foreground">None yet. Choose the one page this keyword is meant for.</span>
          )}
        </div>
        {t && <Checklist target={t} />}
        {canManage && (
          <div>
            <TargetPicker clientId={clientId} keywordId={keywordId} current={t ? (t.page_id ?? t.article_id ?? t.url) : null} />
          </div>
        )}
      </div>

      {error ? (
        <p className="text-sm text-destructive">{error}</p>
      ) : !places ? (
        <Skeleton className="h-24 w-full rounded-lg" />
      ) : (
        <>
          {placement.everywhere && (
            <p className="text-[13px] text-muted-foreground">
              It is on almost every page, like a brand name or a menu word. The strongest places come first.
            </p>
          )}
          {pages.length === 0 && places.articles.length === 0 && (
            <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
              {ready ? "No page or article has it yet." : "The site hasn't been read yet. This fills in by itself."}
            </p>
          )}
          {shown.length > 0 && (
            <ul className="divide-y rounded-lg border">
              {shown.map((p) => (
                <li key={p.id} className="flex flex-col gap-1.5 p-3">
                  <a href={p.url} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-1 text-sm font-medium hover:underline">
                    <span className="truncate">{p.title ?? p.path}</span>
                    <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                  </a>
                  <span className="truncate text-xs text-muted-foreground">{p.path}</span>
                  {(p.state !== "ok" || p.noindex) && <PageStateTag state={p.state} noindex={p.noindex} />}
                  <ZoneTags zones={p.zones} />
                  {p.quotes[0] && <p className="text-[13px] text-muted-foreground">“{p.quotes[0].text}”</p>}
                </li>
              ))}
            </ul>
          )}
          {pages.length > shown.length && (
            <Button type="button" variant="ghost" size="sm" className="self-start" onClick={() => setAll(true)}>
              Show all {pages.length} pages
            </Button>
          )}
          {places.articles.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <h4 className="text-xs font-medium text-muted-foreground">Articles in the app</h4>
              <ul className="divide-y rounded-lg border">
                {places.articles.map((a) => {
                  const status = STATUS_META[a.status as ContentStatus]
                  return (
                    <li key={a.id} className="flex flex-col gap-1.5 p-3">
                      <span className="flex items-center justify-between gap-2">
                        <Link href={`${contentHref}/articles/${a.id}`} className="truncate text-sm font-medium hover:underline">
                          {a.title}
                        </Link>
                        {status && <StatusTag tone={status.tone}>{status.label}</StatusTag>}
                      </span>
                      <ZoneTags zones={a.zones} />
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  )
}

function TargetName({ target, contentHref }: { target: TargetPage; contentHref: string }) {
  if (target.kind === "article")
    return (
      <Link href={`${contentHref}/articles/${target.article_id}`} className="truncate text-sm font-medium hover:underline">
        {target.title}
      </Link>
    )
  return (
    <>
      <a href={target.url ?? undefined} target="_blank" rel="noreferrer" className="truncate text-sm font-medium hover:underline">
        {target.kind === "planned" ? displayUrl(target.url ?? "") : target.title}
      </a>
      {target.kind === "page" && <span className="truncate text-xs text-muted-foreground">{displayUrl(target.url ?? "")}</span>}
    </>
  )
}

const CHECKS: { zone: Zone | "early"; label: string }[] = [
  { zone: "seo_title", label: "SEO title" },
  { zone: "h1", label: "Main heading" },
  { zone: "early", label: "First 100 words" },
  { zone: "text", label: "Text" },
  { zone: "address", label: "Web address" },
  { zone: "meta", label: "Meta description" },
  { zone: "inbound", label: "Other pages link with it" },
]

function Checklist({ target }: { target: TargetPage }) {
  if (target.kind === "planned") return <p className="text-xs text-muted-foreground">Planned: this page isn&apos;t on the site yet.</p>
  if (target.state === "gone" || (target.kind === "article" && target.state === "cancelled"))
    return <p className="text-xs text-danger">This page is gone from the site. Choose another one.</p>
  if (target.kind === "page" && target.state === "unread") return <p className="text-xs text-muted-foreground">This page hasn&apos;t been read yet.</p>
  return (
    <ul className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
      {CHECKS.filter((c) => target.kind === "page" || c.zone !== "inbound").map((c) => {
        const ok = c.zone === "early" ? Boolean(target.hit?.early) : Boolean(target.hit?.zones[c.zone])
        return (
          <li key={c.zone} className={cn("flex items-center gap-1.5", ok && "text-muted-foreground")}>
            {ok ? (
              <Check className="size-3.5 shrink-0 text-success" aria-label="Has it" />
            ) : (
              <span role="img" aria-label="Not there" className="mx-1 size-1.5 shrink-0 rounded-full bg-neutral-dot" />
            )}
            {c.label}
          </li>
        )
      })}
    </ul>
  )
}
