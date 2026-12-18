"use client"

import Link from "next/link"
import { useEffect, useMemo, useState, useTransition } from "react"
import { toast } from "sonner"

import { StatStrip, type StatItem } from "@/components/common/stat-strip"
import { ArrowUpRight, Plus, RefreshCw, Search, Target, TriangleAlert } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Progress } from "@/components/ui/progress"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { PageTypeCell } from "@/features/keyword-roles/components/page-type-cell"
import { PAGE_TYPE_LABEL } from "@/features/keyword-roles/constants"
import { displayUrl, formatDate, formatNumber } from "@/lib/format"
import { SITE_PAGE_TYPES, type SitePageType } from "@/lib/keyword-role/types"
import { compileKeywords } from "@/lib/keyword-match/match"
import { inOrder } from "@/lib/keyword-match/zones"
import { cn } from "@/lib/utils"
import { addSitePage, hideSitePage, loadSitePage, scanSite } from "../actions"
import type { PageFilter, SitePage, SitePageDetail, SiteScan } from "../types"
import { PageStateTag, ZoneTags } from "./bits"
import { MarkedText } from "./marked-text"

type Keyword = { id: string; phrase: string }

const STEP = 100
const isProblem = (p: SitePage) => p.gone || p.noindex || !["ok", "new", "moved"].includes(p.state)

const PROBLEM: Record<NonNullable<NonNullable<SiteScan["settings"]>["problem"]>, { title: string; text: string }> = {
  blocked: {
    title: "The website blocks us",
    text: "Its firewall refuses most pages. Ask the client's developer to allow visitors named LeadMakerBot (shockwave.leadmaker.agency/bot explains it), then scan again.",
  },
  js_only: {
    title: "The website needs JavaScript",
    text: "Most pages are empty until JavaScript runs, so their text can't be read. Google may struggle with them too.",
  },
  unreachable: { title: "The website didn't answer", text: "Check that the address in Overview → Edit details is right. It's tried again with the next scan." },
  robots: { title: "robots.txt keeps us out", text: "The site's robots.txt asks visitors like us to stay away. Add an exception for LeadMakerBot to read it." },
  no_pages: { title: "No pages found", text: "The site has no sitemap and no links we could follow. Add a sitemap in Settings, or add pages by hand." },
}

/** Rankings → On the site: one row per page of the client's website, with its keywords (plan section 6d). */
export function SitePagesView({
  clientId,
  scan,
  keywords,
  lang,
  canManage,
  hasWebsite,
  filter,
  baseHref,
  contentHref,
  onPageHref,
  pageTypes = {},
}: {
  clientId: string
  scan: SiteScan
  keywords: Keyword[]
  /** The language keywords are matched in. */
  lang: string
  canManage: boolean
  hasWebsite: boolean
  filter: PageFilter
  /** The client's Rankings page. */
  baseHref: string
  contentHref: string
  /** On-page SEO, for WordPress Connector pages; null when the viewer can't open it. */
  onPageHref: string | null
  /** page id → what kind of page it is (docs/plans/keyword-roles). */
  pageTypes?: Record<string, { type: SitePageType; manual: boolean }>
}) {
  const [query, setQuery] = useState("")
  const [typeFilter, setTypeFilter] = useState<SitePageType | null>(null)
  const typeOf = (p: SitePage): SitePageType | null => pageTypes[p.id]?.type ?? null
  const [limit, setLimit] = useState(STEP)
  const [openId, setOpenId] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const phrase = useMemo(() => new Map(keywords.map((k) => [k.id, k.phrase])), [keywords])

  // Addresses that lead to another page aren't pages of their own.
  const pages = useMemo(() => scan.pages.filter((p) => p.state !== "moved"), [scan.pages])
  const visible = useMemo(() => pages.filter((p) => !p.hidden), [pages])
  const live = visible.filter((p) => !p.gone)
  const inFilter = (p: SitePage, f: PageFilter) => {
    switch (f) {
      case "with":
        return !p.gone && p.keywords.length > 0
      case "without":
        return !p.gone && p.state === "ok" && p.keywords.length === 0
      case "targets":
        return p.target_of.length > 0
      case "posts":
        return !p.gone && (typeOf(p) ? typeOf(p) === "article" : p.kind === "post")
      case "problems":
        return isProblem(p)
      case "hidden":
        return p.hidden
      default:
        return true
    }
  }
  const count = (f: PageFilter) => (f === "hidden" ? pages : visible).filter((p) => inFilter(p, f)).length
  const href = (f: PageFilter) => `${baseHref}?tab=site${f === "all" || f === filter ? "" : `&show=${f}`}`
  const stat = (f: PageFilter, label: string): StatItem => ({ key: f, label, count: count(f), selected: filter === f, href: href(f) })

  const q = query.trim().toLowerCase()
  const rows = (filter === "hidden" ? pages : visible).filter(
    (p) =>
      inFilter(p, filter) &&
      (!typeFilter || typeOf(p) === typeFilter) &&
      (!q || p.path.toLowerCase().includes(q) || (p.title ?? "").toLowerCase().includes(q) || p.keywords.some((k) => phrase.get(k.id)?.includes(q))),
  )
  const open = scan.pages.find((p) => p.id === openId) ?? null

  const s = scan.settings
  const run = scan.run
  const running = run?.state === "queued" || run?.state === "reading"
  const waiting = live.filter((p) => p.state === "new").length
  const problem = !running && s?.problem ? PROBLEM[s.problem] : null

  const scanNow = () =>
    start(async () => {
      const r = await scanSite(clientId)
      if (r.ok) toast.success("Reading the site. Pages fill in as they're read.")
      else toast.error(r.error)
    })

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {live.length > 0 ? `${formatNumber(live.length)} ${live.length === 1 ? "page" : "pages"}` : "No pages yet"}
          {s?.last_scan_at && ` · last scan ${formatDate(s.last_scan_at)}`}
          {s && !s.enabled ? " · scans are paused" : s?.next_scan_at && s.last_scan_at ? ` · next ${formatDate(s.next_scan_at)}` : ""}
          {s && s.left_out > 0 && (
            <>
              {" "}
              · {formatNumber(s.left_out)} more left out (the limit is {formatNumber(s.page_limit)}
              {canManage && (
                <>
                  ,{" "}
                  <Link href={`${baseHref}?tab=settings`} className="text-brand hover:underline">
                    change it
                  </Link>
                </>
              )}
              )
            </>
          )}
        </p>
        {canManage && hasWebsite && (
          <div className="flex gap-2">
            <AddPage clientId={clientId} />
            <Button variant="outline" size="sm" disabled={pending || running} onClick={scanNow}>
              <RefreshCw className={cn(running && "animate-spin")} />
              {running ? "Scanning…" : "Scan now"}
            </Button>
          </div>
        )}
      </div>

      {running && (
        <div className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3 text-sm">
          <p>
            <span className="font-medium">{run.state === "queued" ? "Looking for the site's pages" : "Reading the site"}</span>
            <span className="text-muted-foreground">
              {run.state === "reading" && ` · ${formatNumber(live.length - waiting)} of ${formatNumber(live.length)} pages read`}. One page a
              second, so the website isn&apos;t slowed down. You can leave this page.
            </span>
          </p>
          {run.state === "reading" && live.length > 0 && (
            <Progress value={((live.length - waiting) / live.length) * 100} aria-label="Pages read" className="max-w-md" />
          )}
        </div>
      )}

      {problem && (
        <div className="flex gap-3 rounded-lg border border-warning/30 bg-warning-soft p-3 text-sm">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
          <div className="flex flex-col gap-0.5">
            <p className="font-medium">{problem.title}</p>
            <p>{problem.text}</p>
          </div>
        </div>
      )}

      {pages.length === 0 ? (
        <div className="flex flex-col gap-1 rounded-lg border border-dashed p-5 text-sm">
          <p className="font-medium">{hasWebsite ? "The site hasn't been read yet" : "This client has no website"}</p>
          <p className="max-w-[64ch] text-muted-foreground">
            {hasWebsite
              ? "Its pages are read once a week, and each tracked keyword is looked up in them. The first scan starts by itself within 10 minutes."
              : "Add the website address in Overview → Edit details. Its pages are then read once a week."}
          </p>
        </div>
      ) : (
        <>
          <StatStrip
            label="Filter pages"
            items={[
              stat("with", "With keywords"),
              stat("without", "Without a keyword"),
              stat("targets", "Target pages"),
              stat("posts", "Blog articles"),
            ]}
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative w-full max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <input
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  setLimit(STEP)
                }}
                placeholder="Find a page or keyword"
                aria-label="Find a page or keyword"
                className="h-8 w-full rounded-lg border border-input bg-card pr-3 pl-8 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/35"
              />
            </div>
            <p className="flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
              {(filter !== "all" || q) && (
                <>
                  Showing {formatNumber(rows.length)} of {formatNumber(filter === "hidden" ? count("hidden") : visible.length)}
                  <Link href={href("all")} scroll={false} onClick={() => setQuery("")} className="text-brand hover:underline">
                    Show all
                  </Link>
                </>
              )}
              {filter !== "problems" && count("problems") > 0 && (
                <Link href={href("problems")} scroll={false} className="inline-flex items-center gap-1 hover:text-foreground hover:underline">
                  <TriangleAlert className="size-3.5 text-warning" aria-hidden />
                  {count("problems")} need a look
                </Link>
              )}
              {filter !== "hidden" && count("hidden") > 0 && (
                <Link href={href("hidden")} scroll={false} className="hover:text-foreground hover:underline">
                  {count("hidden")} left out by hand
                </Link>
              )}
            </p>
          </div>

          <TypeChips
            counts={Object.fromEntries(SITE_PAGE_TYPES.map((t) => [t, live.filter((p) => typeOf(p) === t).length])) as Record<SitePageType, number>}
            active={typeFilter}
            onPick={(t) => {
              setTypeFilter((cur) => (cur === t ? null : t))
              setLimit(STEP)
            }}
          />

          <div className="overflow-x-auto rounded-lg border bg-card">
            <table className="w-full min-w-[880px] text-sm">
              <thead className="bg-muted text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Page</th>
                  <th className="px-3 py-2 text-left font-medium">Type</th>
                  <th className="px-3 py-2 text-left font-medium">Keywords on it</th>
                  <th className="px-3 py-2 text-left font-medium">Target page of</th>
                  <th className="px-3 py-2 text-right font-medium">Words</th>
                  <th className="px-3 py-2 text-left font-medium">State</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.slice(0, limit).map((p) => (
                  <tr key={p.id} className={cn("hover:bg-muted/60", openId === p.id && "bg-brand-soft hover:bg-brand-soft")}>
                    <td className="max-w-[340px] px-3 py-2 align-top">
                      <button type="button" onClick={() => setOpenId(p.id)} className="flex w-full min-w-0 flex-col items-start text-left outline-none hover:underline focus-visible:underline">
                        <span className="w-full truncate font-medium">{p.title ?? p.h1 ?? p.path}</span>
                        <span className="w-full truncate text-xs text-muted-foreground">{p.path}</span>
                      </button>
                    </td>
                    <td className="px-3 py-2 align-top">
                      <PageTypeCell pageId={p.id} type={typeOf(p)} manual={pageTypes[p.id]?.manual ?? false} canManage={canManage} />
                    </td>
                    <td className="max-w-[320px] px-3 py-2 align-top">
                      <KeywordTags page={p} phrase={phrase} />
                    </td>
                    <td className="max-w-[200px] px-3 py-2 align-top text-[13px]">
                      {p.target_of.length ? (
                        <span className="flex items-start gap-1">
                          <Target className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                          {p.target_of.map((id) => phrase.get(id)).filter(Boolean).join(", ")}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right align-top tabular-nums">{p.words !== null ? formatNumber(p.words) : "—"}</td>
                    <td className="px-3 py-2 align-top">
                      <PageStateTag state={p.gone ? "gone" : p.state} noindex={p.noindex} />
                    </td>
                  </tr>
                ))}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-3 py-6 text-sm text-muted-foreground">
                      No pages match.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {rows.length > limit && (
            <Button variant="outline" size="sm" className="self-center" onClick={() => setLimit((n) => n + STEP)}>
              Show {formatNumber(Math.min(STEP, rows.length - limit))} more
            </Button>
          )}
        </>
      )}

      <Sheet open={Boolean(open)} onOpenChange={(o) => !o && setOpenId(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-[600px]">
          {open && (
            <PageDetails
              key={open.id}
              page={open}
              keywords={keywords}
              lang={lang}
              canManage={canManage}
              contentHref={contentHref}
              onPageHref={onPageHref}
              onClose={() => setOpenId(null)}
            />
          )}
        </SheetContent>
      </Sheet>
    </div>
  )
}

function TypeChips({
  counts,
  active,
  onPick,
}: {
  counts: Record<SitePageType, number>
  active: SitePageType | null
  onPick: (t: SitePageType) => void
}) {
  const shown = SITE_PAGE_TYPES.filter((t) => counts[t] > 0)
  if (shown.length < 2) return null
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[13px]" role="group" aria-label="Filter pages by type">
      <span className="mr-1 text-muted-foreground">Type:</span>
      {shown.map((t) => (
        <button
          key={t}
          type="button"
          aria-pressed={active === t}
          onClick={() => onPick(t)}
          className={cn(
            "rounded-full border bg-card px-2.5 py-0.5 hover:bg-muted",
            active === t && "border-brand bg-brand-soft text-brand hover:bg-brand-soft",
          )}
        >
          {PAGE_TYPE_LABEL[t]} <span className="tabular-nums">{counts[t]}</span>
        </button>
      ))}
    </div>
  )
}

function KeywordTags({ page, phrase }: { page: SitePage; phrase: Map<string, string> }) {
  const list = page.keywords.filter((k) => phrase.has(k.id))
  if (!list.length) return <span className="text-[13px] text-muted-foreground">{page.state === "new" ? "Not read yet" : "None"}</span>
  return (
    <span className="flex flex-wrap gap-1">
      {list.slice(0, 3).map((k) => (
        <span
          key={k.id}
          title={`${k.exact ? `${k.exact} word for word` : ""}${k.exact && k.close ? ", " : ""}${k.close ? `${k.close} close` : ""}${k.strong ? ". In the SEO title or main heading" : ""}`}
          className={cn(
            "max-w-full truncate rounded-sm px-1.5 py-px text-xs",
            k.level === "exact" ? (k.strong ? "bg-keyword-focus text-foreground" : "bg-keyword text-foreground") : "border border-dashed border-keyword-line text-muted-foreground",
          )}
        >
          {phrase.get(k.id)}
        </span>
      ))}
      {list.length > 3 && <span className="px-1 text-xs text-muted-foreground">+{list.length - 3}</span>}
    </span>
  )
}

function AddPage({ clientId }: { clientId: string }) {
  const [open, setOpen] = useState(false)
  const [url, setUrl] = useState("")
  const [pending, start] = useTransition()
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm">
          <Plus />
          Add a page
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[340px]" align="end">
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            start(async () => {
              const r = await addSitePage(clientId, url)
              if (!r.ok) return void toast.error(r.error)
              toast.success("Page added. It's read in a moment.")
              setUrl("")
              setOpen(false)
            })
          }}
        >
          <label htmlFor="site-page-url" className="text-sm font-medium">
            A page the scan missed
          </label>
          <Input id="site-page-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com/car-insurance" autoFocus />
          <Button type="submit" size="sm" disabled={pending || !url.trim()}>
            {pending ? "Adding…" : "Add page"}
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  )
}

function PageDetails({
  page: p,
  keywords,
  lang,
  canManage,
  contentHref,
  onPageHref,
  onClose,
}: {
  page: SitePage
  keywords: Keyword[]
  lang: string
  canManage: boolean
  contentHref: string
  onPageHref: string | null
  onClose: () => void
}) {
  const [detail, setDetail] = useState<SitePageDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [picked, setPicked] = useState<string | null>(null)
  const [pending, start] = useTransition()
  useEffect(() => {
    let stale = false
    void loadSitePage(p.id).then((r) => {
      if (stale) return
      if (r.ok) setDetail(r.data!)
      else setError(r.error)
    })
    return () => {
      stale = true
    }
  }, [p.id])
  const compiled = useMemo(() => compileKeywords(picked ? keywords.filter((k) => k.id === picked) : keywords, lang), [keywords, picked, lang])
  const blocks = detail?.zones ? inOrder(detail.zones) : []

  return (
    <>
      <SheetHeader className="border-b">
        <SheetTitle className="pr-8">{p.title ?? p.h1 ?? p.path}</SheetTitle>
        <SheetDescription asChild>
          <div className="flex flex-col gap-2">
            <a href={p.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 break-all hover:text-foreground hover:underline">
              {displayUrl(p.url)}
              <ArrowUpRight className="size-3.5 shrink-0" aria-hidden />
            </a>
            <span className="flex flex-wrap items-center gap-2 text-xs">
              <PageStateTag state={p.gone ? "gone" : p.state} noindex={p.noindex} />
              {p.last_read_at && <span>Read {formatDate(p.last_read_at)}</span>}
              {p.via === "connector" && <span>· through the WordPress plugin</span>}
            </span>
          </div>
        </SheetDescription>
      </SheetHeader>

      <div className="flex flex-col gap-6 px-4 pb-6">
        {(p.article_id || (p.wp_id && onPageHref)) && (
          <div className="flex flex-wrap gap-2">
            {p.article_id && (
              <Button asChild size="sm" variant="outline">
                <Link href={`${contentHref}/articles/${p.article_id}`}>Open the article</Link>
              </Button>
            )}
            {p.wp_id && onPageHref && (
              <Button asChild size="sm" variant="outline">
                <Link href={onPageHref}>WordPress On-Page SEO</Link>
              </Button>
            )}
          </div>
        )}

        {error ? (
          <p className="text-sm text-destructive">{error}</p>
        ) : !detail ? (
          <Skeleton className="h-48 w-full rounded-lg" />
        ) : (
          <>
            <section className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold">Keywords on this page</h3>
              {detail.hits.length === 0 ? (
                <p className="text-sm text-muted-foreground">{detail.zones ? "None of the tracked keywords are on it." : "Its text hasn't been read."}</p>
              ) : (
                <ul className="divide-y rounded-lg border">
                  {detail.hits.map((h) => (
                    <li key={h.keyword_id} className="flex flex-col gap-1.5 p-3">
                      <button
                        type="button"
                        aria-pressed={picked === h.keyword_id}
                        title="Show only this keyword in the text below"
                        onClick={() => setPicked(picked === h.keyword_id ? null : h.keyword_id)}
                        className="flex items-center gap-1.5 text-left text-sm font-medium hover:underline"
                      >
                        {h.phrase}
                        {p.target_of.includes(h.keyword_id) && <Target className="size-3.5 text-success" aria-label="Target page of this keyword" />}
                        {picked === h.keyword_id && <span className="text-xs font-normal text-muted-foreground">shown below</span>}
                      </button>
                      <ZoneTags zones={h.zones} />
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {detail.zones && (
              <section className="flex flex-col gap-2">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-sm font-semibold">The page&apos;s text</h3>
                  {picked && (
                    <button type="button" className="text-xs text-brand hover:underline" onClick={() => setPicked(null)}>
                      Mark all keywords
                    </button>
                  )}
                </div>
                <dl className="flex flex-col gap-1.5 rounded-lg border p-3 text-[13px]">
                  <div>
                    <dt className="text-xs text-muted-foreground">SEO title</dt>
                    <dd>{detail.zones.seoTitle ? <MarkedText text={detail.zones.seoTitle} keywords={compiled} lang={lang} /> : "None"}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Meta description</dt>
                    <dd>{detail.zones.meta ? <MarkedText text={detail.zones.meta} keywords={compiled} lang={lang} /> : "None"}</dd>
                  </div>
                </dl>
                <div className="flex max-h-[60svh] flex-col gap-2 overflow-y-auto rounded-lg border p-3 text-[13px] leading-6">
                  {blocks.map((b, i) =>
                    b.zone === "text" ? (
                      <p key={i}>
                        <MarkedText text={b.text} keywords={compiled} lang={lang} />
                      </p>
                    ) : (
                      <p key={i} className={cn("pt-1 font-semibold", b.zone === "h1" && "text-base")}>
                        <MarkedText text={b.text} keywords={compiled} lang={lang} />
                      </p>
                    ),
                  )}
                  {blocks.length === 0 && <p className="text-muted-foreground">No text on this page.</p>}
                </div>
                <p className="text-xs text-muted-foreground">
                  Without the menu, header and footer.{p.cut ? " This page is very long, so only its first part is kept." : ""}
                </p>
              </section>
            )}
          </>
        )}

        {canManage && (
          <div className="border-t pt-4">
            <Button
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await hideSitePage(p.id, !p.hidden)
                  if (!r.ok) return void toast.error(r.error)
                  toast.success(p.hidden ? "The page counts again" : "Left out. It no longer counts for any keyword")
                  onClose()
                })
              }
            >
              {p.hidden ? "Count this page again" : "Leave this page out"}
            </Button>
          </div>
        )}
      </div>
    </>
  )
}
