import { ExternalLink, Plus } from "@/components/icons"
import Link from "next/link"

import { PlatformLogo } from "@/components/brand/platform-icons"
import { StatusTag } from "@/components/common/status"
import { Button } from "@/components/ui/button"
import { formatNumber } from "@/lib/format"
import { cn } from "@/lib/utils"
import { PLATFORM_META } from "@/features/connections/constants"
import { ARTICLE_FILTERS, POST_FILTER_LABEL, REMOVED_LABEL, STATUS_META, type PostFilter, type PostPlatform } from "../constants"
import type { ApprovalMode, ArticleRow, ConnectorSiteLite, ContentBase, FilterCounts, GitSiteLite, Page, PostRow } from "../queries"
import { PAGE_SIZE } from "../list"
import { APPROVAL_META } from "../upgrade-constants"
import type { Label, Member } from "../upgrade-queries"
import { FilterTabs, ListSearch, Pager } from "./list-tools"
import { ImportPosts, PostRows } from "./post-rows"
import { formatInZone } from "../time"
import { DeployStatus } from "./deploy-status"
import { expiresIn } from "./site-sync"

/** Builds Content page links that keep the current tab and filters. */
export type Href = (patch: Record<string, string | null>) => string

// ---------------------------------------------------------------------------
// Month progress
// ---------------------------------------------------------------------------

export function ProgressStrip({ progress, href }: { progress: ContentBase["progress"]; href: Href }) {
  const clear = { q: null, page: null, platform: null }
  const plural = (n: number, one: string, many: string) => `${formatNumber(n)} ${n === 1 ? one : many}`
  // "Needs attention" opens the list that actually holds the problem.
  const attention =
    progress.failedPosts > 0
      ? href({ ...clear, tab: "posts", status: "failed" })
      : progress.brokenScheduled > 0
        ? href({ ...clear, tab: "posts", status: "scheduled" })
        : progress.failedArticles > 0
          ? href({ ...clear, tab: "articles", status: "failed" })
          : href({ ...clear, tab: "posts", status: "failed" })
  const attentionHint = [
    progress.failedPosts > 0 ? plural(progress.failedPosts, "post failed", "posts failed") : null,
    progress.failedArticles > 0 ? plural(progress.failedArticles, "article failed", "articles failed") : null,
    progress.brokenScheduled > 0 ? `${plural(progress.brokenScheduled, "scheduled post", "scheduled posts")} on an account to reconnect` : null,
    progress.changes > 0 ? `${plural(progress.changes, "change", "changes")} asked by the client` : null,
    progress.overdue > 0 ? `${plural(progress.overdue, "approval", "approvals")} overdue` : null,
  ]
    .filter(Boolean)
    .join(" · ")
  const items: { key: string; label: string; value: number; of: number | null; to: string; hint: string | null }[] = [
    {
      key: "articles",
      label: "Articles this month",
      value: progress.articles,
      of: progress.articlesTarget,
      to: href({ ...clear, tab: "articles", status: progress.seoToPaste > 0 ? "published" : null }),
      hint: progress.seoToPaste > 0 ? `${plural(progress.seoToPaste, "article", "articles")} with SEO fields to paste` : null,
    },
    {
      key: "gbp",
      label: "Google posts this month",
      value: progress.gbpPosts,
      of: progress.gbpTarget,
      to: href({ ...clear, tab: "posts", status: "published", platform: "googlebusiness" }),
      hint: null,
    },
    {
      key: "scheduled",
      label: "Scheduled",
      value: progress.scheduledPosts + progress.scheduledArticles,
      of: null,
      to: href({ ...clear, tab: progress.scheduledPosts === 0 && progress.scheduledArticles > 0 ? "articles" : "posts", status: "scheduled" }),
      hint:
        progress.waiting > 0
          ? `${formatNumber(progress.waiting)} more waiting on the client`
          : progress.scheduledPosts > 0 && progress.scheduledArticles > 0
            ? `${plural(progress.scheduledPosts, "post", "posts")} · ${plural(progress.scheduledArticles, "article", "articles")}`
            : null,
    },
    { key: "failed", label: "Needs attention", value: progress.failed, of: null, to: attention, hint: attentionHint || null },
  ]
  return (
    <nav aria-label="This month" className="grid grid-cols-2 divide-x divide-y rounded-lg border bg-card sm:grid-cols-4 sm:divide-y-0">
      {items.map((i) => (
        <Link key={i.key} href={i.to} scroll={false} className="flex flex-col gap-1 px-4 py-3 transition-colors hover:bg-muted/50">
          <span className="text-xs text-muted-foreground">{i.label}</span>
          <span className={cn("text-xl font-semibold tabular-nums", i.key === "failed" && i.value > 0 && "text-danger")}>
            {formatNumber(i.value)}
            {i.of !== null && i.of > 0 && <span className="text-sm font-normal text-muted-foreground"> of {formatNumber(i.of)}</span>}
          </span>
          {i.hint && <span className="truncate text-xs text-muted-foreground" title={i.hint}>{i.hint}</span>}
        </Link>
      ))}
    </nav>
  )
}

// ---------------------------------------------------------------------------
// Calendar
// ---------------------------------------------------------------------------

const pad = (n: number) => String(n).padStart(2, "0")
const ymd = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
const parse = (s: string) => {
  const [y, m, d] = s.split("-").map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}
const addDaysUtc = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000)

/** The days the calendar shows (Sunday weeks), as yyyy-mm-dd. */
export function calendarRange(view: "month" | "week", anchor: string): { days: string[]; from: string; to: string } {
  const a = parse(anchor)
  let start: Date
  let count: number
  if (view === "week") {
    start = addDaysUtc(a, -a.getUTCDay())
    count = 7
  } else {
    const first = new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), 1))
    start = addDaysUtc(first, -first.getUTCDay())
    const last = new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth() + 1, 0))
    const end = addDaysUtc(last, 6 - last.getUTCDay())
    count = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1
  }
  const days = Array.from({ length: count }, (_, i) => ymd(addDaysUtc(start, i)))
  return { days, from: days[0], to: ymd(addDaysUtc(parse(days.at(-1)!), 1)) }
}

export function shiftAnchor(view: "month" | "week", anchor: string, by: number) {
  const a = parse(anchor)
  return view === "week" ? ymd(addDaysUtc(a, by * 7)) : ymd(new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth() + by, 1)))
}

// ---------------------------------------------------------------------------
// Posts list
// ---------------------------------------------------------------------------

export const postTitle = (p: Pick<PostRow, "title" | "content">) =>
  p.title || p.content.replace(/\s+/g, " ").trim().slice(0, 90) || "Untitled post"

export function PostsList({
  list,
  filter,
  counts,
  q,
  platform,
  platforms,
  basePath,
  tz,
  href,
  canWrite,
  clientId,
  labels,
  team,
  reach,
  approvalMode,
}: {
  clientId: string
  labels: Label[]
  team: Member[]
  /** post id → people reached */
  reach: Record<string, number>
  approvalMode: ApprovalMode
  list: Page<PostRow>
  filter: PostFilter
  counts: FilterCounts
  q: string | null
  /** The one platform shown, or null for all. */
  platform: PostPlatform | null
  /** The client's platforms, for the filter. */
  platforms: PostPlatform[]
  /** /clients/<slug>/content: where the search form sends its fields. */
  basePath: string
  tz: string
  href: Href
  canWrite: boolean
}) {
  const posts = list.rows
  const narrowed = Boolean(q || platform)
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <FilterTabs label="Post status" filter={filter} counts={counts} hrefFor={(f) => href({ status: f === "all" ? null : f, page: null, post: null })} />
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <ListSearch
            action={basePath}
            q={q}
            keep={{ tab: "posts", status: filter === "all" ? null : filter, platform }}
            placeholder="Search posts"
            clearHref={href({ q: null, page: null })}
          />
          {canWrite && <ImportPosts clientId={clientId} />}
          {canWrite && (
            <Button asChild size="sm">
              <Link href={href({ post: "new", date: null })} scroll={false}>
                <Plus />
                New post
              </Link>
            </Button>
          )}
        </div>
      </div>

      {platforms.length > 1 && (
        <div role="radiogroup" aria-label="Platform" className="flex flex-wrap items-center gap-1">
          <PlatformChip active={!platform} href={href({ platform: null, page: null })}>
            All platforms
          </PlatformChip>
          {platforms.map((p) => (
            <PlatformChip key={p} active={platform === p} href={href({ platform: p, page: null })}>
              <PlatformLogo platform={p} className="size-3.5" />
              {PLATFORM_META[p].label}
            </PlatformChip>
          ))}
        </div>
      )}

      {posts.length === 0 ? (
        <div className="rounded-lg border border-dashed bg-card px-6 py-12 text-center">
          <p className="text-sm font-medium">
            {narrowed ? "Nothing matches" : filter === "all" ? "No posts yet" : `No ${POST_FILTER_LABEL[filter].toLowerCase()}`}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {narrowed ? (
              <>
                Try other words, or{" "}
                <Link className="underline" href={href({ q: null, platform: null, page: null })} scroll={false}>
                  clear the search and platform
                </Link>
                .
              </>
            ) : (
              "Write a post once and send it to every connected account, now or on a schedule."
            )}
          </p>
        </div>
      ) : (
        <PostRows
          clientId={clientId}
          posts={posts}
          hrefs={Object.fromEntries(posts.map((p) => [p.id, href({ post: p.id })]))}
          tz={tz}
          labels={labels}
          team={team}
          reach={reach}
          approvalMode={approvalMode}
          canWrite={canWrite}
        />
      )}
      <Pager page={list.page} pages={list.pages} total={list.total} pageSize={PAGE_SIZE} hrefFor={(n) => href({ page: n > 1 ? String(n) : null })} />
    </div>
  )
}

function PlatformChip({ active, href, children }: { active: boolean; href: string; children: React.ReactNode }) {
  return (
    <Link
      role="radio"
      aria-checked={active}
      href={href}
      scroll={false}
      className={cn(
        "flex h-7 items-center gap-1.5 rounded-md border px-2 text-xs whitespace-nowrap transition-colors",
        active ? "border-foreground/40 bg-muted font-medium text-foreground" : "bg-card text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </Link>
  )
}

// ---------------------------------------------------------------------------
// Articles list
// ---------------------------------------------------------------------------

export function ArticlesList({
  list,
  filter,
  counts,
  q,
  basePath,
  href,
  tz,
  editorHref,
  canWrite,
  hasWordPress,
  gitSites = [],
  connectorSites = [],
  connectionsHref,
  keywordCounts = {},
  nowIso,
}: {
  list: Page<ArticleRow>
  filter: PostFilter
  counts: FilterCounts
  q: string | null
  basePath: string
  href: Href
  tz: string
  editorHref: (id: string) => string
  canWrite: boolean
  hasWordPress: boolean
  gitSites?: GitSiteLite[]
  connectorSites?: ConnectorSiteLite[]
  connectionsHref: string
  /** Tracked keywords found in each article, by article id. */
  keywordCounts?: Record<string, number>
  nowIso: string
}) {
  const sites = [
    ...connectorSites.map((w) => w.label),
    ...(hasWordPress ? [connectorSites.length ? "WordPress via Zernio" : "WordPress"] : []),
    ...gitSites.map((g) => g.label),
  ]
  const articles = list.rows
  const now = new Date(nowIso)
  const several = sites.length > 1
  const labelOf = (a: ArticleRow) =>
    a.siteKind === "git"
      ? (gitSites.find((g) => g.id === a.gitConnectionId)?.label ?? a.gitRepo ?? "Git site")
      : a.siteKind === "wp_connector"
        ? (connectorSites.find((w) => w.id === a.wpConnectionId)?.label ?? "WordPress")
        : "WordPress"
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {sites.length ? (
            `Articles go to ${sites.length === 1 ? (hasWordPress && !connectorSites.length ? "the client's WordPress site" : sites[0]) : sites.join(" or ")}.`
          ) : (
            <>
              No website connected yet. Articles can be written now and published once the site is{" "}
              <Link className="underline" href={connectionsHref}>
                connected
              </Link>
              .
            </>
          )}
        </p>
        {canWrite && (
          <Button asChild size="sm">
            <Link href={editorHref("new")}>
              <Plus />
              New article
            </Link>
          </Button>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <FilterTabs label="Article status" filters={ARTICLE_FILTERS} filter={filter} counts={counts} hrefFor={(f) => href({ status: f === "all" ? null : f, page: null })} />
        <ListSearch
          action={basePath}
          q={q}
          keep={{ tab: "articles", status: filter === "all" ? null : filter }}
          placeholder="Search title or keyword"
          clearHref={href({ q: null, page: null })}
        />
      </div>
      {articles.length === 0 ? (
        <div className="rounded-lg border border-dashed bg-card px-6 py-12 text-center">
          <p className="text-sm font-medium">{q ? "Nothing matches" : filter === "all" ? "No articles yet" : `No ${POST_FILTER_LABEL[filter].toLowerCase()}`}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {q ? (
              <>
                Try other words, or{" "}
                <Link className="underline" href={href({ q: null, page: null })} scroll={false}>
                  clear the search
                </Link>
                .
              </>
            ) : (
              "Write blog articles for the client's keywords and publish or schedule them on their website."
            )}
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium">Title</th>
                <th className="px-3 py-2 font-medium">Keyword</th>
                <th className="px-3 py-2 text-right font-medium">Words</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2 font-medium">Date</th>
                <th className="px-3 py-2 font-medium">SEO fields</th>
                <th className="px-3 py-2 font-medium">
                  <span className="sr-only">Link</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {articles.map((a) => {
                const meta = STATUS_META[a.status]
                const when = a.removedAt ?? a.publishedAt ?? a.publishAt
                return (
                  <tr key={a.id} className="hover:bg-muted/40">
                    <td className="max-w-[320px] px-4 py-2.5">
                      <Link href={editorHref(a.id)} className="block truncate font-medium hover:underline">
                        {a.title || "Untitled article"}
                      </Link>
                      {several && <span className="block truncate text-xs text-muted-foreground">{labelOf(a)}</span>}
                      {a.lastError && <span className="block truncate text-xs text-danger">{a.lastError}</span>}
                    </td>
                    <td className="max-w-[180px] px-3 py-2.5 text-muted-foreground">
                      <span className="block truncate">{a.focusKeyword ?? "–"}</span>
                      {keywordCounts[a.id] > 0 && (
                        <span className="block text-xs" title="Tracked keywords found in the article">
                          {keywordCounts[a.id]} tracked {keywordCounts[a.id] === 1 ? "keyword" : "keywords"}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{formatNumber(a.wordCount)}</td>
                    <td className="px-3 py-2.5">
                      <span className="flex flex-wrap items-center gap-1.5">
                        {a.removedHow ? (
                          <StatusTag tone="warning">{REMOVED_LABEL[a.removedHow]}</StatusTag>
                        ) : a.status === "draft" && a.approval !== "none" ? (
                          <StatusTag tone={APPROVAL_META[a.approval].tone}>{APPROVAL_META[a.approval].label}</StatusTag>
                        ) : (
                          <StatusTag tone={meta.tone}>{meta.label}</StatusTag>
                        )}
                        {a.siteKind === "git" && a.gitDeployState !== "live" && <DeployStatus article={a} compact />}
                        {a.status === "published" && a.siteState === "changed" && <StatusTag tone="info">Edited on the site</StatusTag>}
                        {a.status === "published" && a.siteState === "not_showing" && <StatusTag tone="warning">Not showing on the site</StatusTag>}
                        {a.deleteAfter && <span className="text-xs text-muted-foreground">{expiresIn(a.deleteAfter, now)}</span>}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground tabular-nums">{when ? formatInZone(when, tz) : "–"}</td>
                    <td className="px-3 py-2.5">
                      {a.status === "published" && (a.siteKind === "git" || a.siteKind === "wp_connector") ? (
                        <StatusTag tone="success">{a.siteKind === "git" ? "In the post" : "Sent"}</StatusTag>
                      ) : a.status === "published" ? (
                        a.seoPastedAt ? (
                          <StatusTag tone="success">Pasted</StatusTag>
                        ) : (
                          <StatusTag tone="warning">To paste</StatusTag>
                        )
                      ) : (
                        <span className="text-muted-foreground">–</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      {(a.siteKind !== "wordpress" ? a.status === "published" && a.liveUrl : a.wpUrl) && (
                        <a href={(a.siteKind !== "wordpress" ? a.liveUrl : a.wpUrl) ?? undefined} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground" aria-label="Open on the site">
                          <ExternalLink className="size-4" />
                        </a>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <Pager page={list.page} pages={list.pages} total={list.total} pageSize={PAGE_SIZE} hrefFor={(n) => href({ page: n > 1 ? String(n) : null })} />
    </div>
  )
}
