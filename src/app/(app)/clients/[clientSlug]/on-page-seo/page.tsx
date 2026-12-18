import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { Suspense } from "react"

import {
  CircleAlert,
  Database,
  Download,
  FileText,
  GitCompareArrows,
  History,
  Plug,
  type IconComponent,
} from "@/components/icons"
import { SectionTabs } from "@/components/common/section-tabs"
import { StatStrip, StatStripSkeleton, type StatItem } from "@/components/common/stat-strip"
import { AccessGuard } from "@/components/layout/access-guard"
import { PageHeader } from "@/components/layout/page-header"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { getClientBySlug } from "@/features/clients/queries"
import { getKeywordsByWpPage } from "@/features/keyword-placement/queries"
import { HistoryList } from "@/features/wp-connector/components/on-page/history-list"
import { PagesTable } from "@/features/wp-connector/components/on-page/pages-table"
import { RedirectsPanel } from "@/features/wp-connector/components/on-page/redirects-panel"
import { SchemaPanel } from "@/features/wp-connector/components/on-page/schema-panel"
import { OnPageToolbar } from "@/features/wp-connector/components/on-page/toolbar"
import { ISSUE_INFO, type IssueCode } from "@/features/wp-connector/issues"
import {
  getIssueCounts,
  getOnPageChanges,
  getOnPageRows,
  getOnPageSites,
  getTrackedKeywords,
  PAGE_SIZE,
  type OnPageFilter,
} from "@/features/wp-connector/on-page"
import { clientUsesWordPress } from "@/features/wp-connector/queries"
import { getRedirectsView, getSchemaView } from "@/features/wp-connector/site-tools"
import { SEO_PLUGIN_LABEL } from "@/features/wp-connector/types"
import { getCurrentMember } from "@/lib/auth"
import { isWpConnectorEnabled } from "@/lib/env.server"
import { formatRelative } from "@/lib/format"
import { clientHref, findClientSection } from "@/lib/navigation"
import { can } from "@/lib/roles"
import { cn } from "@/lib/utils"

export const metadata: Metadata = { title: "WordPress On-Page SEO" }

type Props = PageProps<"/clients/[clientSlug]/on-page-seo">

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

/** The issue filters, in the order the strip shows them. */
const STRIP: { key: IssueCode | "any"; label: string }[] = [
  { key: "any", label: "With issues" },
  { key: "noindex_important", label: "Hidden from Google" },
  { key: "missing_title", label: "No title" },
  { key: "missing_description", label: "No description" },
  { key: "duplicate_title", label: "Duplicate titles" },
  { key: "duplicate_description", label: "Duplicate descriptions" },
  { key: "title_long", label: "Title too long" },
  { key: "title_short", label: "Title too short" },
  { key: "description_long", label: "Description too long" },
  { key: "description_short", label: "Description too short" },
  { key: "thin_content", label: "Thin content" },
  { key: "no_focus_keyword", label: "No focus keyword" },
]
const ISSUE_KEYS = new Set<string>(STRIP.map((s) => s.key))

const TABS = ["pages", "redirects", "schema", "history"] as const
type Tab = (typeof TABS)[number]
const TAB_LABEL: Record<Tab, string> = {
  pages: "Pages",
  redirects: "Redirects",
  schema: "Schema",
  history: "History",
}
const TAB_META: Record<Tab, { icon: IconComponent; description: string }> = {
  pages: { icon: FileText, description: "Every page with its title, description and issues" },
  redirects: { icon: GitCompareArrows, description: "Old links sent on to the right page" },
  schema: { icon: Database, description: "Business details Google reads from the site" },
  history: { icon: History, description: "Every change we made, with Undo" },
}

export default function OnPageSeoPage({ params, searchParams }: Props) {
  return (
    <div className="flex flex-col gap-8">
      <Suspense fallback={null}>
        <AccessGuard item={findClientSection("on-page-seo")!} />
      </Suspense>
      <Suspense fallback={<PageSkeleton />}>
        <Content params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function Content({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const [{ clientSlug }, search, member] = await Promise.all([
    params,
    searchParams,
    getCurrentMember(),
  ])
  const client = await getClientBySlug(clientSlug)
  if (!client) notFound()

  const base = clientHref(client.slug, "on-page-seo")
  const connectionsHref = clientHref(client.slug, "connections")
  const isAdmin = can(member.role, "integrations.manage")
  const canEdit = can(member.role, "website.edit")
  const canConnect = can(member.role, "connections.manage")

  // Pilot: until WP_CONNECTOR_ENABLED=1, only admins use the LeadMaker Connector.
  if (!isWpConnectorEnabled() && !isAdmin) {
    return (
      <>
        <PageHeader eyebrow={client.name} title="WordPress On-Page SEO" />
        <Empty
          title="Not available yet"
          text="WordPress On-Page SEO works with the LeadMaker Connector WordPress plugin, which is being tried with a few clients first."
        />
      </>
    )
  }

  const [sites, usesWordPress] = await Promise.all([
    getOnPageSites(client.id),
    clientUsesWordPress(client.id),
  ])
  // Not a WordPress website (the sidebar hides this page then): say so, in case of an old link.
  if (sites.length === 0 && !usesWordPress) {
    return (
      <>
        <PageHeader eyebrow={client.name} title="WordPress On-Page SEO" />
        <Empty
          title="Only for WordPress websites"
          text="This client's website isn't on WordPress, so this page isn't used for them. If the site does run on WordPress, connect it on Connections and the page comes back in the menu."
          action={
            canConnect ? (
              <div>
                <Button asChild variant="outline">
                  <Link href={connectionsHref}>
                    <Plug />
                    Open Connections
                  </Link>
                </Button>
              </div>
            ) : undefined
          }
        />
      </>
    )
  }
  if (sites.length === 0) {
    return (
      <>
        <PageHeader
          eyebrow={client.name}
          title="WordPress On-Page SEO"
          description="Every page and post of the client's website with its SEO title and description, what to fix, and edits sent straight to the site."
        />
        <Empty
          title="No website connected"
          text="Connect the client's WordPress site with the LeadMaker Connector plugin. Its pages show here a few minutes later."
          action={
            canConnect ? (
              <div className="flex flex-wrap gap-2">
                <Button asChild>
                  <Link href={connectionsHref}>
                    <Plug />
                    Connect WordPress
                  </Link>
                </Button>
                <Button asChild variant="outline">
                  <a href="/downloads/leadmaker-connector.zip" download>
                    <Download />
                    Download the plugin
                  </a>
                </Button>
              </div>
            ) : undefined
          }
        />
      </>
    )
  }

  const site =
    sites.find((s) => s.id === one(search.site)) ??
    sites.find((s) => s.status === "connected") ??
    sites[0]
  const tab: Tab = TABS.find((t) => t === one(search.tab)) ?? "pages"
  const rawIssue = one(search.issue)
  const rawType = one(search.type)
  const rawSort = one(search.sort)
  const filter: OnPageFilter = {
    issue: rawIssue && ISSUE_KEYS.has(rawIssue) ? (rawIssue as IssueCode | "any") : null,
    type: rawType === "page" || rawType === "post" ? rawType : null,
    q: one(search.q)?.trim().slice(0, 80) || null,
    sort: rawSort === "modified" || rawSort === "title" ? rawSort : "issues",
    page: Math.max(1, Math.min(500, Number.parseInt(one(search.page) ?? "1", 10) || 1)),
  }

  const [counts, data, changes, keywords, redirects, schema, found] = await Promise.all([
    getIssueCounts(site.id),
    tab === "pages" ? getOnPageRows(site.id, filter) : Promise.resolve(null),
    tab === "history" ? getOnPageChanges(site.id, { limit: 200 }) : Promise.resolve(null),
    tab === "pages" && canEdit ? getTrackedKeywords(client.id) : Promise.resolve([]),
    tab === "redirects" ? getRedirectsView(site.id, site.homeUrl) : Promise.resolve(null),
    tab === "schema"
      ? getSchemaView({ id: client.id, name: client.name }, site.id, site.homeUrl)
      : Promise.resolve(null),
    tab === "pages" ? getKeywordsByWpPage(client.id, site.id) : Promise.resolve({}),
  ])

  const href = (over: Record<string, string | null>) => {
    const p = new URLSearchParams()
    const cur: Record<string, string | null> = {
      site: sites.length > 1 ? site.id : null,
      tab: tab === "pages" ? null : tab,
      issue: filter.issue,
      type: filter.type,
      q: filter.q,
      sort: filter.sort === "issues" ? null : filter.sort,
      page: null,
      ...over,
    }
    for (const [k, v] of Object.entries(cur)) if (v) p.set(k, v)
    const s = p.toString()
    return s ? `${base}?${s}` : base
  }

  const strip: StatItem[] = [
    {
      key: "all",
      label: "All pages",
      count: counts._all ?? 0,
      href: href({ issue: null }),
      selected: filter.issue === null,
    },
    ...STRIP.filter((s) => s.key === "any" || (counts[s.key] ?? 0) > 0 || filter.issue === s.key)
      .filter((s) => s.key !== "no_focus_keyword" || site.supportsFocus)
      .map((s) => ({
        key: s.key,
        label: s.label,
        count: s.key === "any" ? (counts._any ?? 0) : (counts[s.key] ?? 0),
        href: href({ issue: s.key }),
        selected: filter.issue === s.key,
        tone:
          s.key === "noindex_important"
            ? ("danger" as const)
            : s.key === "any" || ISSUE_INFO[s.key as IssueCode]?.severity === "warning"
              ? ("warning" as const)
              : undefined,
      })),
  ]

  const seoLabel =
    site.seoPlugin !== "none" && site.seoName ? site.seoName : SEO_PLUGIN_LABEL[site.seoPlugin]
  const describe = [
    site.name ?? site.host,
    seoLabel,
    site.lastSyncAt ? `pages read ${formatRelative(site.lastSyncAt)}` : "pages not read yet",
  ].join(" · ")
  const editBlocked = !canEdit
    ? null
    : site.status !== "connected"
      ? "The site needs attention (see Connections), so changes can't be sent right now."
      : !site.canWrite
        ? "The client switched off “Update SEO titles and meta descriptions” in the plugin's settings."
        : site.supports && site.supports.length === 0
          ? "LeadMaker can't edit this site's SEO plugin. It works with Yoast SEO, Rank Math, All in One SEO, SEOPress and The SEO Framework."
          : null
  const scopeOff = (scope: string) => site.scopes.length > 0 && !site.scopes.includes(scope)
  const siteBlocked = (scope: string, what: string) =>
    !canEdit
      ? null
      : site.status !== "connected"
        ? "The site needs attention (see Connections), so changes can't be sent right now."
        : scopeOff(scope)
          ? `The client switched off “${what}” in the plugin's settings.`
          : null
  const redirectsBlocked = siteBlocked("redirects.write", "Manage redirects")
  const schemaBlocked = siteBlocked("schema.write", "Add business details for search engines")
  const tabBlocked =
    tab === "redirects" ? redirectsBlocked : tab === "schema" ? schemaBlocked : editBlocked

  return (
    <>
      <PageHeader
        eyebrow={client.name}
        title="WordPress On-Page SEO"
        description={
          <>
            <a
              href={site.homeUrl}
              target="_blank"
              rel="noreferrer"
              className="underline-offset-4 hover:underline"
            >
              {site.host}
            </a>
            {" · "}
            {describe.split(" · ").slice(1).join(" · ")}
          </>
        }
        actions={
          <OnPageToolbar
            connectionId={site.id}
            canSync={canEdit || canConnect}
            sites={
              sites.length > 1
                ? sites.map((s) => ({ id: s.id, host: s.host, href: `${base}?site=${s.id}` }))
                : null
            }
            currentSite={site.id}
          />
        }
      />

      {!site.blogPublic && (
        <Notice tone="danger">
          The whole website is hidden from Google: in WordPress, Settings → Reading → “Discourage
          search engines from indexing this site” is ticked.
        </Notice>
      )}
      {site.status === "needs_attention" && (
        <Notice tone="warning">
          {site.lastError ?? "The site needs attention."}{" "}
          {canConnect && (
            <Link href={connectionsHref} className="font-medium text-brand hover:underline">
              Open Connections
            </Link>
          )}
        </Notice>
      )}
      {tabBlocked && site.status === "connected" && <Notice tone="warning">{tabBlocked}</Notice>}

      <SectionTabs
        label="WordPress On-Page SEO sections"
        active={tab}
        tabs={TABS.map((t) => ({
          key: t,
          label: TAB_LABEL[t],
          ...TAB_META[t],
          href: href({ tab: t === "pages" ? null : t }),
        }))}
      />

      {tab === "pages" &&
        ((counts._all ?? 0) === 0 ? (
          <Empty
            title={site.syncing ? "Reading the site's pages" : "No pages yet"}
            text={
              site.syncing
                ? "The first read is still going. Large sites take a few runs; this page fills in as it goes."
                : "Pages show here after the site is read. Use Sync now, or wait for the next automatic read."
            }
          />
        ) : (
          <>
            <StatStrip items={strip} label="Filter pages by issue" />
            {data && (
              <PagesTable
                key={`${site.id}|${filter.issue}|${filter.type}|${filter.q}|${filter.sort}|${filter.page}`}
                site={{
                  id: site.id,
                  homeUrl: site.homeUrl,
                  supports: site.supports,
                  supportsFocus: site.supportsFocus,
                }}
                rows={data.rows}
                total={data.total}
                filter={filter}
                pageSize={PAGE_SIZE}
                basePath={base}
                siteParam={sites.length > 1 ? site.id : null}
                csvName={`${client.slug}-on-page-seo`}
                keywords={keywords}
                found={found}
                canEdit={canEdit}
                editBlocked={editBlocked}
              />
            )}
          </>
        ))}
      {tab === "redirects" &&
        redirects &&
        (redirects.ok ? (
          <RedirectsPanel
            connectionId={site.id}
            homeUrl={site.homeUrl}
            backend={redirects.backend}
            max={redirects.max}
            redirects={redirects.redirects}
            suggestions={redirects.suggestions}
            changes={redirects.changes}
            canEdit={canEdit}
            editBlocked={redirectsBlocked}
          />
        ) : (
          <Empty title="Couldn't read the redirects" text={redirects.error} />
        ))}
      {tab === "schema" && schema && (
        <SchemaPanel
          connectionId={site.id}
          homeUrl={site.homeUrl}
          view={schema}
          profileHref={clientHref(client.slug, "onboarding")}
          canEdit={canEdit}
          editBlocked={schemaBlocked}
        />
      )}
      {tab === "history" && changes && (
        <HistoryList changes={changes} canUndo={canEdit && !editBlocked} showPage />
      )}
    </>
  )
}

function Notice({ tone, children }: { tone: "warning" | "danger"; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "flex gap-3 rounded-lg border p-3 text-sm",
        tone === "warning" && "border-warning/30 bg-warning-soft",
        tone === "danger" && "border-danger/30 bg-danger-soft",
      )}
    >
      <CircleAlert
        className={cn("mt-0.5 size-4 shrink-0", tone === "danger" ? "text-danger" : "text-warning")}
        aria-hidden
      />
      <p>{children}</p>
    </div>
  )
}

function Empty({ title, text, action }: { title: string; text: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border bg-card p-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        <p className="max-w-[60ch] text-sm text-muted-foreground">{text}</p>
      </div>
      {action}
    </div>
  )
}

function PageSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <Skeleton className="h-12 w-1/2" />
      <StatStripSkeleton count={6} />
      <Skeleton className="h-96 w-full rounded-lg" />
    </div>
  )
}
