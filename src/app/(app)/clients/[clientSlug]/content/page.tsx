import { CircleAlert, FileText, Plus } from "@/components/icons"
import { getArticleGaps } from "@/features/keyword-roles/queries"
import type { Metadata } from "next"
import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { after } from "next/server"
import { Suspense } from "react"

import { SectionTabs } from "@/components/common/section-tabs"
import { AccessGuard } from "@/components/layout/access-guard"
import { PageHeader } from "@/components/layout/page-header"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { getClientBySlug } from "@/features/clients/queries"
import type { Db } from "@/features/connections/sync"
import { ConfirmProvider } from "@/features/content/components/confirm"
import { CONTENT_TAB_META } from "@/features/content/components/section-tabs"
import { MediaLibrary } from "@/features/content/components/media-library"
import { SettingsForm } from "@/features/content/components/settings-form"
import { PlanBoard, type PlanItem } from "@/features/content/components/plan-board"
import { PendingRemovals, SiteWatch } from "@/features/content/components/site-sync"
import { getPendingRemovals } from "@/features/content/site-sync/queries"
import { getArticleKeywordCounts } from "@/features/keyword-placement/queries"
import { ArticlesList, calendarRange, PostsList, postTitle, ProgressStrip, shiftAnchor, type Href } from "@/features/content/components/views"
import {
  ARTICLE_FILTERS,
  statusesFor,
  TAB_LABEL,
  TABS,
  type ContentTab,
  type PostFilter,
  type PostPlatform,
} from "@/features/content/constants"
import {
  getArticles,
  getArticlesPage,
  getContentBase,
  getKeywordChoices,
  getMedia,
  getPosts,
  getPostsPage,
  needsReconcile,
  type ArticleRow,
  type Page,
  type PostRow,
} from "@/features/content/queries"
import { RECHECK_OPEN_MS } from "@/features/content/in-flight"
import { reconcileContent } from "@/features/content/server"
import { formatInZone, utcToZoned } from "@/features/content/time"
import { SettingsUpgrade } from "@/features/content/components/settings-upgrade"
import { getContentTeam, getIdeas, getIdeasBetween, getLabels, getReachByPost, getSnippets, type Idea } from "@/features/content/upgrade-queries"
import { agencyMonth } from "@/lib/dates"
import { OverviewRefresher } from "@/features/overview/components/overview-refresher"
import { getCurrentMember } from "@/lib/auth"
import { hasAnthropicKey, hasZernioApiKey } from "@/lib/env.server"
import { clientHref, findClientSection } from "@/lib/navigation"
import { can } from "@/lib/roles"
import { createSupabaseAdminClient, hasSupabaseSecretKey } from "@/lib/supabase/admin"

export const metadata: Metadata = { title: "Content" }

type Props = PageProps<"/clients/[clientSlug]/content">

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null

export default function ContentPage({ params, searchParams }: Props) {
  return (
    <div className="flex flex-col gap-8">
      <Suspense fallback={null}>
        <AccessGuard item={findClientSection("content")!} />
      </Suspense>
      <Suspense fallback={<PageSkeleton />}>
        <Content params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function Content({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const [{ clientSlug }, search, member] = await Promise.all([params, searchParams, getCurrentMember()])
  const client = await getClientBySlug(clientSlug)
  if (!client) notFound()

  const base = clientHref(client.slug, "content")
  const q = {
    tab: (TABS as readonly string[]).includes(one(search.tab) ?? "") ? (one(search.tab) as ContentTab) : "calendar",
    status: (ARTICLE_FILTERS as readonly string[]).includes(one(search.status) ?? "") ? (one(search.status) as PostFilter) : "all",
    view: one(search.view) === "week" ? ("week" as const) : one(search.view) === "list" ? ("list" as const) : ("month" as const),
    d: /^\d{4}-\d{2}-\d{2}$/.test(one(search.d) ?? "") ? one(search.d)! : null,
    post: one(search.post),
    date: /^\d{4}-\d{2}-\d{2}$/.test(one(search.date) ?? "") ? one(search.date) : null,
    // Lists: search words, one platform, the page number.
    q: (one(search.q) ?? "").trim().slice(0, 80) || null,
    platform: one(search.platform),
    page: Math.min(10_000, Math.max(1, Number.parseInt(one(search.page) ?? "1", 10) || 1)),
  }
  // Old links (?post=…) open the post's own page now.
  if (q.post) redirect(`${base}/posts/${encodeURIComponent(q.post)}${q.date ? `?date=${q.date}` : ""}`)

  // Links keep the tab and filters. A post (or a new post on a day) has its own page.
  const href: Href = (patch) => {
    if (patch.post) return `${base}/posts/${patch.post}${patch.date ? `?date=${patch.date}` : ""}`
    const merged: Record<string, string | null> = {
      tab: q.tab,
      status: q.status,
      view: q.view,
      d: q.d,
      q: q.q,
      platform: q.platform,
      page: q.page > 1 ? String(q.page) : null,
      post: null,
      date: null,
      ...patch,
    }
    if (merged.tab === "calendar") merged.tab = null
    if (merged.status === "all") merged.status = null
    if (merged.view === "month") merged.view = null
    const sp = new URLSearchParams()
    for (const [k, v] of Object.entries(merged)) if (v) sp.set(k, v)
    return `${base}${sp.size ? `?${sp}` : ""}`
  }

  const canWrite = can(member.role, "content.write")
  const canSettings = can(member.role, "content.settings")
  const data = await getContentBase(client.id)
  const tz = data.settings.timezone
  const nowIso = new Date().toISOString()
  const today = utcToZoned(nowIso, tz).date
  const anchor = q.d ?? today
  const zernioReady = hasZernioApiKey()

  // Posts whose time passed and articles WordPress should have published: look again, quietly.
  if (zernioReady && hasSupabaseSecretKey() && (await needsReconcile(client.id))) {
    after(async () => {
      try {
        await reconcileContent(createSupabaseAdminClient() as unknown as Db, { clientId: client.id, budget: 30, every: RECHECK_OPEN_MS })
      } catch (error) {
        console.error("[content] page reconcile failed", error)
      }
    })
  }

  // The Plan tab: a month as a list against the targets, or the calendar (month or week).
  const range = calendarRange(q.view === "week" ? "week" : "month", anchor)
  const planMonth = `${anchor.slice(0, 7)}-01`
  const onPlan = q.tab === "calendar"
  // The platform filter only offers platforms this client has.
  const platforms = [...new Set(data.accounts.map((a) => a.platform as PostPlatform))]
  const platform = platforms.includes(q.platform as PostPlatform) ? (q.platform as PostPlatform) : null
  const emptyPosts: Page<PostRow> = { rows: [], total: 0, page: 1, pages: 1 }
  const emptyArticles: Page<ArticleRow> = { rows: [], total: 0, page: 1, pages: 1 }
  const [posts, articles, postList, articleList, media, ideas, labels, team, keywords, snippets, keywordCounts, pendingRemovals, articleGaps] = await Promise.all([
    q.tab === "calendar" ? getPosts(client.id, { from: addDayIso(range.from, -1), to: addDayIso(range.to, 1), limit: 500 }) : Promise.resolve([]),
    q.tab === "calendar" ? getArticles(client.id, { from: addDayIso(range.from, -1), to: addDayIso(range.to, 1) }) : Promise.resolve([]),
    q.tab === "posts" ? getPostsPage(client.id, { statuses: statusesFor(q.status), q: q.q, platform, page: q.page }) : Promise.resolve(emptyPosts),
    q.tab === "articles" ? getArticlesPage(client.id, { statuses: statusesFor(q.status), q: q.q, page: q.page, removed: q.status === "removed" }) : Promise.resolve(emptyArticles),
    q.tab === "media" ? getMedia(client.id) : Promise.resolve([]),
    // The list shows the whole month's ideas (dated or not); the calendar only the dated ones it has room for.
    onPlan ? (q.view === "list" ? getIdeas(client.id, planMonth) : getIdeasBetween(client.id, range.from, range.to)) : Promise.resolve([] as Idea[]),
    onPlan || q.tab === "posts" || q.tab === "settings" ? getLabels(client.id) : Promise.resolve([]),
    onPlan || q.tab === "posts" ? getContentTeam() : Promise.resolve([]),
    onPlan && q.view === "list" ? getKeywordChoices(client.id) : Promise.resolve([]),
    q.tab === "settings" ? getSnippets(client.id) : Promise.resolve([]),
    q.tab === "articles" ? getArticleKeywordCounts(client.id) : Promise.resolve({}),
    q.tab === "articles" ? getPendingRemovals(client.id) : Promise.resolve([]),
    onPlan && q.view === "list" ? getArticleGaps(client.id) : Promise.resolve([]),
  ])
  const reach = q.tab === "posts" ? Object.fromEntries(await getReachByPost(postList.rows.filter((p) => p.status === "published" || p.status === "partial").map((p) => p.id))) : {}
  const sending = [...posts, ...postList.rows].some((p) => p.status === "publishing")
  const editorHref = (id: string) => `${base}/articles/${id}`

  const clock = (iso: string) => formatInZone(iso, tz, { month: undefined, day: undefined })
  const planItems: PlanItem[] = onPlan
    ? [
        ...posts.flatMap<PlanItem>((p) => {
          const when = p.scheduledFor ?? p.publishedAt
          if (!when) return []
          const platforms = p.targets.map((t) => t.platform)
          return [
            {
              kind: "post",
              id: p.id,
              day: utcToZoned(when, tz).date,
              time: clock(when),
              title: postTitle(p),
              status: p.status,
              approval: p.approval,
              platforms,
              slot: platforms.includes("googlebusiness") ? "gbp_post" : "social_post",
              labelId: p.labelId,
              assigneeId: p.assigneeId,
              href: href({ post: p.id }),
              movable: p.status === "draft" || p.status === "cancelled" || p.status === "scheduled",
              note: p.approval === "changes_requested" ? p.approvalNote : p.lastError,
            },
          ]
        }),
        ...articles.flatMap<PlanItem>((a) => {
          const when = a.publishAt ?? a.publishedAt
          if (!when) return []
          return [
            {
              kind: "article",
              id: a.id,
              day: utcToZoned(when, tz).date,
              time: clock(when),
              title: a.title || "Untitled article",
              status: a.status,
              approval: a.approval,
              platforms: [],
              slot: "article",
              labelId: a.labelId,
              assigneeId: a.assigneeId,
              href: editorHref(a.id),
              movable: a.status === "draft",
              note: a.approval === "changes_requested" ? a.approvalNote : a.lastError,
            },
          ]
        }),
        ...ideas
          .filter((i) => !i.postId && !i.articleId)
          .map<PlanItem>((i) => ({
            kind: "idea",
            id: i.id,
            day: i.plannedOn,
            time: null,
            title: i.title,
            status: "idea",
            approval: "none",
            platforms: [],
            slot: i.kind,
            labelId: i.labelId,
            assigneeId: i.assigneeId,
            href: null,
            movable: true,
            note: [i.keyword ? `Keyword: ${i.keyword}` : null, i.note].filter(Boolean).join("\n") || null,
          })),
      ]
    : []
  // Published this month: the Overview's own numbers for the current month, the list's for others.
  const thisMonth = planMonth === agencyMonth()
  const planDone = {
    article: thisMonth ? data.progress.articles : planItems.filter((i) => i.kind === "article" && i.status === "published").length,
    gbp_post: thisMonth ? data.progress.gbpPosts : planItems.filter((i) => i.slot === "gbp_post" && i.status === "published").length,
  }
  const planView = q.view
  const stepView = planView === "week" ? "week" : "month"
  const planTitle =
    planView === "week"
      ? `${new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${range.days[0]}T00:00:00Z`))} – ${new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(`${range.days[6]}T00:00:00Z`))}`
      : new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${planMonth}T00:00:00Z`))

  const nothingConnected =
    data.accounts.length === 0 && data.wordpress.length === 0 && data.gitSites.length === 0 && data.connectorSites.length === 0

  return (
    <ConfirmProvider>
      <PageHeader
        eyebrow={client.name}
        title="Content"
        description="Social posts and blog articles for this client, written by the team and published through Zernio."
        actions={
          canWrite ? (
            <>
              <Button asChild variant="outline">
                <Link href={editorHref("new")}>
                  <FileText />
                  New article
                </Link>
              </Button>
              <Button asChild>
                <Link href={href({ post: "new", date: null })} scroll={false}>
                  <Plus />
                  New post
                </Link>
              </Button>
            </>
          ) : null
        }
      />

      {!zernioReady && (
        <Notice>
          Zernio isn&apos;t set up yet, so social posts and WordPress articles can&apos;t be published{data.gitSites.length || data.connectorSites.length ? " (articles for Git-based sites and LeadMaker Connector sites still can)" : ""}. An admin needs to add ZERNIO_API_KEY.
        </Notice>
      )}
      {zernioReady && nothingConnected && (
        <Notice>
          Nothing is connected for {client.name} yet. Connect their social accounts and website (WordPress or a Git-based site) in{" "}
          <Link className="underline" href={clientHref(client.slug, "connections")}>
            Connections
          </Link>{" "}
          to publish. Drafts can be written now.
        </Notice>
      )}

      <ProgressStrip progress={data.progress} href={href} />

      <SectionTabs
        label="Content sections"
        active={q.tab}
        tabs={TABS.map((t) => ({
          key: t,
          label: TAB_LABEL[t],
          ...CONTENT_TAB_META[t],
          href: href({ tab: t, status: null, view: null, d: null, q: null, platform: null, page: null }),
          count: (t === "posts" ? data.progress.scheduledPosts : t === "articles" ? data.progress.scheduledArticles : 0) || undefined,
          countLabel: "scheduled",
        }))}
      />

      {q.tab === "calendar" && (
        <PlanBoard
          clientId={client.id}
          view={planView}
          title={planTitle}
          days={range.days}
          month={planMonth}
          today={today}
          items={planItems}
          labels={labels}
          team={team}
          keywords={keywords}
          articleGaps={articleGaps}
          targets={{ article: data.progress.articlesTarget, gbp_post: data.progress.gbpTarget }}
          done={planDone}
          approvalPosts={data.settings.approvalPosts}
          approvalArticles={data.settings.approvalArticles}
          canWrite={canWrite}
          nav={{
            prev: href({ d: shiftAnchor(stepView, anchor, -1) }),
            next: href({ d: shiftAnchor(stepView, anchor, 1) }),
            today: href({ d: null }),
            list: href({ view: "list" }),
            month: href({ view: null }),
            week: href({ view: "week" }),
          }}
          newPostHref={`${base}/posts/new`}
          newArticleHref={editorHref("new")}
        />
      )}
      {q.tab === "posts" && (
        <PostsList
          list={postList}
          filter={q.status}
          counts={data.counts.posts}
          q={q.q}
          platform={platform}
          platforms={platforms}
          basePath={base}
          tz={tz}
          href={href}
          canWrite={canWrite}
          clientId={client.id}
          labels={labels}
          team={team}
          reach={reach}
          approvalMode={data.settings.approvalPosts}
        />
      )}
      {q.tab === "articles" && (
        <>
        <SiteWatch clientId={client.id} />
        <PendingRemovals sites={pendingRemovals} canWrite={canWrite} />
        <ArticlesList
          list={articleList}
          filter={q.status}
          counts={data.counts.articles}
          q={q.q}
          basePath={base}
          href={href}
          tz={tz}
          editorHref={editorHref}
          canWrite={canWrite}
          hasWordPress={data.wordpress.length > 0}
          gitSites={data.gitSites}
          connectorSites={data.connectorSites}
          connectionsHref={clientHref(client.slug, "connections")}
          keywordCounts={keywordCounts}
          nowIso={nowIso}
        />
        </>
      )}
      {q.tab === "media" && <MediaLibrary clientId={client.id} media={media} canWrite={canWrite} />}
      {q.tab === "settings" && (
        <SettingsForm
          clientId={client.id}
          settings={data.settings}
          wordpress={data.wordpress}
          gitSites={data.gitSites}
          connectorSites={data.connectorSites}
          canEdit={canSettings}
          connectionsHref={clientHref(client.slug, "connections")}
        />
      )}
      {q.tab === "settings" && (
        <SettingsUpgrade
          clientId={client.id}
          settings={data.settings}
          labels={labels}
          snippets={snippets}
          canEdit={canSettings}
          canWrite={canWrite}
          aiReady={hasAnthropicKey()}
          clientSite={data.clientSite}
        />
      )}


      {sending && <OverviewRefresher every={10_000} />}
    </ConfirmProvider>
  )
}

/** A day's UTC midnight, moved by whole days (a day of slack covers any time zone). */
const addDayIso = (d: string, days: number) => new Date(Date.parse(`${d}T00:00:00Z`) + days * 86_400_000).toISOString()

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex gap-3 rounded-lg border border-warning/30 bg-warning-soft p-3 text-sm">
      <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
      <p>{children}</p>
    </div>
  )
}

function PageSkeleton() {
  return (
    <div className="flex flex-col gap-8">
      <Skeleton className="h-16 w-[420px] max-w-full" />
      <Skeleton className="h-[70px] w-full rounded-lg" />
      <Skeleton className="h-9 w-[420px] max-w-full rounded-lg" />
      <Skeleton className="h-[480px] w-full rounded-lg" />
    </div>
  )
}
