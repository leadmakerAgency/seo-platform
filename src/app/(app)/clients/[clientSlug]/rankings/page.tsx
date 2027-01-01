import { CircleAlert, Plug, Search } from "@/components/icons"
import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { Suspense } from "react"

import { StatStripSkeleton } from "@/components/common/stat-strip"
import { AccessGuard } from "@/components/layout/access-guard"
import { PageHeader } from "@/components/layout/page-header"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { Skeleton } from "@/components/ui/skeleton"
import { getClientBySlug } from "@/features/clients/queries"
import { SitePagesView } from "@/features/keyword-placement/components/site-pages-view"
import { SiteScanSettings } from "@/features/keyword-placement/components/site-scan-settings"
import { ServicesCard } from "@/features/keyword-roles/components/services-card"
import { getRoleContext, getServicesCard } from "@/features/keyword-roles/queries"
import { getPlacement, getSiteScan } from "@/features/keyword-placement/queries"
import { ROLE_FILTERS, ROLE_ISSUES } from "@/features/keyword-roles/constants"
import { PAGE_FILTERS, type PageFilter } from "@/features/keyword-placement/types"
import { ISSUE, type PlacementIssue } from "@/features/keyword-placement/warnings"
import { OverviewRefresher } from "@/features/overview/components/overview-refresher"
import { formatCheckDay } from "@/features/rankings/components/bits"
import { AddKeywordsDialog, CheckNowButton } from "@/features/rankings/components/keyword-dialogs"
import { MarketSwitcher, type LocationsContext } from "@/features/rankings/components/keyword-locations"
import { KeywordsView, type KeywordFilter } from "@/features/rankings/components/keywords-view"
import { ResearchView, type Swap, type TrackedLite } from "@/features/rankings/components/research-view"
import { ScanSettings } from "@/features/rankings/components/scan-settings"
import { ScanView } from "@/features/rankings/components/scan-view"
import { RankingsSectionTabs, type RankingsTab } from "@/features/rankings/components/section-tabs"
import { SettingsView } from "@/features/rankings/components/settings-view"
import { ENGINES } from "@/features/rankings/constants"
import { getMarkets } from "@/features/rankings/markets"
import { placeLabel, placeShort } from "@/features/rankings/place-names"
import {
  getBudgetStatus,
  getDismissed,
  getRankingsData,
  getResearchData,
} from "@/features/rankings/queries"
import { getScanLost, getScanOverview, getScanPage, getTrackedScanFacts, type ScanFilter } from "@/features/rankings/scan-queries"
import type { ScanSource } from "@/features/rankings/scan-sources"
import type { Verdict } from "@/features/rankings/scan-verdicts"
import { suggestSwaps } from "@/features/rankings/scoring"
import { ensureRankSettings } from "@/features/rankings/setup"
import { hasWordPressSite } from "@/features/wp-connector/queries"
import { getCurrentMember } from "@/lib/auth"
import type { Db } from "@/lib/dataforseo/client"
import { hasDataForSeo, isWpConnectorEnabled } from "@/lib/env.server"
import { countryName, formatNumber } from "@/lib/format"
import { clientHref, findClientSection } from "@/lib/navigation"
import { can } from "@/lib/roles"
import { createSupabaseAdminClient, hasSupabaseSecretKey } from "@/lib/supabase/admin"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { cn } from "@/lib/utils"

export const metadata: Metadata = { title: "Rankings" }

type Props = PageProps<"/clients/[clientSlug]/rankings">
type Tab = RankingsTab
const VERDICT_PARAMS: Verdict[] = ["keep", "quick_win", "brand", "watch", "skip"]
const SOURCE_PARAMS: (ScanSource | "several")[] = ["dataforseo", "search_console", "google_business", "several"]

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)
const FILTERS: KeywordFilter[] = [
  "all",
  "top3",
  "top10",
  "missing",
  "maps3",
  "weak",
  ...(Object.keys(ISSUE) as PlacementIssue[]),
  ...ROLE_FILTERS,
  ...ROLE_ISSUES,
]

export default function RankingsPage({ params, searchParams }: Props) {
  return (
    <div className="flex flex-col gap-8">
      <Suspense fallback={null}>
        <AccessGuard item={findClientSection("rankings")!} />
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

  const canManage = can(member.role, "rankings.manage")
  const isAdmin = can(member.role, "integrations.manage")
  const configured = hasDataForSeo()

  // Create the client's rank settings on first visit (service role: the viewer can already
  // see this client, checked by getClientBySlug through RLS). Where to search is never taken
  // from the client's address: someone picks it in Settings (docs/plans/target-locations).
  if (hasSupabaseSecretKey()) {
    try {
      await ensureRankSettings(createSupabaseAdminClient() as Db, client.id)
    } catch (e) {
      console.error("[rankings] could not prepare settings", e)
    }
  }

  const rawTab = one(search.tab)
  const tab: Tab =
    rawTab === "research" ? "research" : rawTab === "now" ? "now" : rawTab === "site" ? "site" : rawTab === "settings" && canManage ? "settings" : "keywords"
  const rawFilter = one(search.show) as KeywordFilter | undefined
  const filter: KeywordFilter = rawFilter && FILTERS.includes(rawFilter) ? rawFilter : "all"
  const showDismissed = tab === "research" && one(search.dismissed) === "1"

  // Search locations: Keywords, Ranking now and Find better keywords show one (?market=slug,
  // home by default); Settings lists them all.
  const md = await getMarkets(client.id)
  const home = md.markets.find((m) => m.isHome) ?? null
  const perMarket = tab !== "settings" && tab !== "site"
  const rawMarket = perMarket ? one(search.market) : undefined
  const market = (rawMarket && md.markets.find((m) => m.slug === rawMarket)) || home
  const several = md.markets.length > 1
  const away = market && !market.isHome ? market : null
  const here =
    perMarket && several && market
      ? new Set([...md.keywordMarkets].filter(([, ids]) => ids.includes(market.id)).map(([id]) => id))
      : null
  const marketQuery = away && perMarket ? `&market=${away.slug}` : ""
  // The picked location's own name ("Phoenix", "United States"), for "searches a month in …".
  const marketPlace = market ? placeShort(market.locationName) : null

  const [data, research, budget, dismissed, placement, siteScan, servicesCard, roleContext, hasWordPress] = await Promise.all([
    getRankingsData(client.id, marketPlace, market, here),
    getResearchData(client.id, market?.id ?? null),
    tab === "settings" && isAdmin ? getBudgetStatus() : Promise.resolve(null),
    showDismissed ? getDismissed(client.id, market?.id ?? null) : Promise.resolve(null),
    getPlacement(client.id),
    tab === "site" || tab === "settings" ? getSiteScan(client.id) : Promise.resolve(null),
    tab === "settings" ? getServicesCard(client.id) : Promise.resolve(null),
    tab === "keywords" || tab === "site" ? getRoleContext(client.id) : Promise.resolve(null),
    tab === "site" ? hasWordPressSite(client.id) : false,
  ])

  const base = clientHref(client.slug, "rankings")
  const connectionsHref = clientHref(client.slug, "connections")

  // Keep protection: what the latest ranking scan says about each tracked keyword. A keyword
  // judged Keep is never weak (and so never offered as a swap).
  const scanFacts = await getTrackedScanFacts(client.id, data.keywords.map((k) => k.phrase), away?.id ?? null)
  for (const k of data.keywords) {
    k.scan = scanFacts.get(k.phrase) ?? null
    if (k.scan?.verdict === "keep") k.weak = []
  }

  // Rankings → Ranking now (and its settings section).
  const { data: site } =
    tab === "now" || tab === "settings" || tab === "site"
      ? await (await createSupabaseServerClient()).from("clients").select("website").eq("id", client.id).maybeSingle()
      : { data: null }
  const scanOverview =
    tab === "now" || tab === "settings"
      ? await getScanOverview(client.id, site?.website ?? null, market ? { id: market.id, isHome: market.isHome } : null)
      : null
  const rawV = one(search.v)
  const rawSrc = one(search.src) as ScanSource | "several" | undefined
  const showLost = rawV === "lost"
  const scanFilter: ScanFilter = {
    verdict: VERDICT_PARAMS.includes(rawV as Verdict) ? (rawV as Verdict) : null,
    source: rawSrc && SOURCE_PARAMS.includes(rawSrc) ? rawSrc : null,
    q: one(search.q)?.slice(0, 80) || null,
    untracked: one(search.untracked) === "1",
  }
  const scanId = scanOverview?.latest && scanOverview.latest.status !== "failed" ? scanOverview.latest.id : null
  const [scanPage, scanLost] =
    tab === "now" && scanId
      ? await Promise.all([
          showLost ? Promise.resolve(null) : getScanPage(client.id, scanId, scanFilter),
          showLost ? getScanLost(client.id, scanId) : Promise.resolve([]),
        ])
      : [null, []]

  const settings = data.settings
  const engines = market ? market.engines : ENGINES
  const weak = data.keywords.filter((k) => k.weak.length > 0)
  const now = new Date()
  const researchRunning = research.lastRun?.status === "queued" || research.lastRun?.status === "running"

  const tracked: TrackedLite[] = data.keywords.map((k) => ({
    id: k.id,
    phrase: k.phrase,
    topic: k.topic,
    score: k.score,
    weak: k.weak,
    localVolume: k.localVolume,
    nationalVolume: k.nationalVolume,
    intent: k.intent,
  }))
  const trackedSet = new Set(data.keywords.map((k) => k.phrase))
  // Quick wins from the scan are worth pushing, not swapping.
  const swapMap = suggestSwaps(weak.filter((k) => k.scan?.verdict !== "quick_win"), research.candidates, trackedSet)
  const swaps: Swap[] = weak
    .filter((k) => swapMap.has(k.id))
    .map((k) => ({ keyword: tracked.find((t) => t.id === k.id)!, candidate: swapMap.get(k.id)! }))
  const toOption = (c: (typeof research.candidates)[number]) => ({
    keyword_norm: c.keyword_norm,
    phrase: c.phrase,
    score: c.score,
    local_volume: c.local_volume,
    national_volume: c.national_volume,
    topic: c.topic,
  })
  const replaceOptions = research.candidates
    .filter((c) => c.status === "new" && !trackedSet.has(c.keyword_norm))
    .slice(0, 40)
    .map(toOption)
  const suggested = Object.fromEntries([...swapMap].map(([id, c]) => [id, toOption(c)]))

  const where = market ? market.locationName.split(",").slice(0, 2).join(", ") : null
  const describe = [
    settings?.paused
      ? "Weekly checks are paused"
      : `Checked weekly on mobile${where ? ` from ${where}` : ""}${several && !perMarket ? ` and ${md.markets.length - 1} more` : ""}`,
    data.lastCheckAt ? `last check ${formatCheckDay(data.lastCheckAt)}` : null,
    !settings?.paused && settings?.next_run_at && data.keywords.length ? `next ${formatCheckDay(settings.next_run_at)}` : null,
  ]
    .filter(Boolean)
    .join(" · ")

  const checkBlocked = !configured
    ? "DataForSEO isn't connected yet."
    : !home
      ? "Choose a search location in Settings first."
      : data.keywords.length === 0
        ? "Add keywords first."
        : data.openRun
          ? "A check is running now."
          : null

  const marketChoices = md.markets.map((m) => ({ id: m.id, label: placeLabel(m.locationName), isHome: m.isHome }))
  const keywordMarkets = Object.fromEntries(md.keywordMarkets)
  const locations: LocationsContext | null =
    several && market
      ? {
          clientId: client.id,
          markets: md.markets.map((m) => ({
            id: m.id,
            slug: m.slug,
            label: placeLabel(m.locationName),
            short: placeShort(m.locationName),
            isHome: m.isHome,
          })),
          activeId: market.id,
          keywordMarkets,
          canManage,
        }
      : null

  const tabs: { id: Tab; count?: number }[] = [
    { id: "keywords", count: data.keywords.length + data.notHere.length },
    { id: "now" },
    { id: "site" },
    { id: "research", count: swaps.length || undefined },
    ...(canManage ? [{ id: "settings" as const }] : []),
  ]

  return (
    <>
      <PageHeader
        eyebrow={client.name}
        title="Rankings"
        description={describe}
        actions={
          canManage ? (
            <>
              {weak.length > 0 && (
                <Button asChild variant="ghost">
                  <Link href={`${base}?tab=keywords${marketQuery}&show=weak`} scroll={false}>
                    <CircleAlert className="text-warning" />
                    {weak.length} weak
                  </Link>
                </Button>
              )}
              <CheckNowButton clientId={client.id} disabledReason={checkBlocked} />
              <AddKeywordsDialog
                clientId={client.id}
                used={data.keywords.length + data.notHere.length}
                limit={data.limit}
                markets={marketChoices}
              />
            </>
          ) : undefined
        }
      />

      {!configured && <SetupNotice isAdmin={isAdmin} />}
      {configured && settings && !home && (
        <Notice tone="warning">
          Choose where to check rankings. Nothing is checked until a search location is picked: the
          client&apos;s address isn&apos;t used, because a client can be in one country and sell in
          another.{" "}
          {canManage ? (
            <Link href={`${base}?tab=settings`} className="font-medium text-brand hover:underline">
              Choose a search location
            </Link>
          ) : (
            "An account manager can choose it in Settings."
          )}
        </Notice>
      )}
      {data.openRun && (
        <div className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3 text-sm">
          <p>
            <span className="font-medium">
              {data.openRun.scope === "partial" ? "Checking the new keywords" : "Checking every keyword"}
            </span>
            <span className="text-muted-foreground">
              {data.openRun.total > 0
                ? ` · ${formatNumber(data.openRun.done)} of ${formatNumber(data.openRun.total)} results in`
                : " · starting"}
              . Usually a few minutes; this page updates by itself.
            </span>
          </p>
          {data.openRun.total > 0 && (
            <Progress value={(data.openRun.done / data.openRun.total) * 100} aria-label="Check progress" className="max-w-md" />
          )}
        </div>
      )}
      {!data.openRun && data.lastRun && (data.lastRun.status === "partial" || data.lastRun.status === "failed") && (
        <Notice tone="warning">
          {data.lastRun.status === "failed"
            ? "The last check didn't finish"
            : "Some results from the last check didn't come back"}
          {data.lastRun.error ? `: ${data.lastRun.error}` : "."} The next weekly check tries again.
        </Notice>
      )}

      <RankingsSectionTabs base={base} active={tab} tabs={tabs} keep={marketQuery} />
      {perMarket && locations && <MarketSwitcher ctx={locations} baseHref={base} tab={tab} />}

      {tab === "keywords" &&
        (data.keywords.length === 0 && data.notHere.length === 0 ? (
          <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed p-5 text-sm">
            <Search className="size-4 text-muted-foreground" aria-hidden />
            <div className="flex flex-col gap-1">
              <p className="font-medium">No keywords tracked yet</p>
              <p className="max-w-[64ch] text-muted-foreground">
                Run keyword research to find the {formatNumber(data.limit)} best keywords for this
                client, or add the ones you already know. Each one is checked on Google, Maps and Bing
                every week.
              </p>
            </div>
            {canManage && (
              <div className="flex flex-wrap gap-2">
                <Button asChild>
                  <Link href={`${base}?tab=research`}>Find keywords</Link>
                </Button>
                <AddKeywordsDialog
                  clientId={client.id}
                  used={0}
                  limit={data.limit}
                  markets={marketChoices}
                  trigger={<Button variant="outline">Add keywords</Button>}
                />
              </div>
            )}
          </div>
        ) : (
          <KeywordsView
            keywords={data.keywords}
            engines={engines}
            filter={filter}
            baseHref={base}
            canManage={canManage}
            replaceOptions={replaceOptions}
            suggested={suggested}
            country={market?.countryIso ?? null}
            clientSlug={client.slug}
            locations={locations}
            notHere={data.notHere}
            clientId={client.id}
            placement={placement}
            contentHref={clientHref(client.slug, "content")}
            pageTypes={roleContext?.pageTypes ?? {}}
            settingsHref={`${base}?tab=settings`}
          />
        ))}

      {tab === "site" && siteScan && (
        <SitePagesView
          clientId={client.id}
          scan={siteScan}
          keywords={[...data.keywords, ...data.notHere].map((k) => ({ id: k.id, phrase: k.phrase }))}
          lang={home?.language ?? "en"}
          canManage={canManage}
          hasWebsite={Boolean(site?.website)}
          filter={PAGE_FILTERS.includes(one(search.show) as PageFilter) ? (one(search.show) as PageFilter) : "all"}
          baseHref={base}
          contentHref={clientHref(client.slug, "content")}
          onPageHref={hasWordPress && (isWpConnectorEnabled() || isAdmin) ? clientHref(client.slug, "on-page-seo") : null}
          pageTypes={roleContext?.byId ?? {}}
        />
      )}

      {tab === "now" && scanOverview && (
        <ScanView
          clientId={client.id}
          clientSlug={client.slug}
          baseHref={base}
          connectionsHref={connectionsHref}
          overview={scanOverview}
          page={scanPage}
          lost={scanLost}
          filter={scanFilter}
          showLost={showLost}
          canManage={canManage}
          keywordsUsed={data.keywords.length}
          keywordLimit={data.limit}
          nowIso={now.toISOString()}
          marketId={market?.id ?? null}
          marketSlug={away?.slug ?? null}
          place={several && away ? placeShort(away.locationName) : null}
        />
      )}

      {tab === "research" && (
        <ResearchView
          clientId={client.id}
          clientSlug={client.slug}
          city={marketPlace}
          country={market?.countryIso ?? null}
          marketId={market?.id ?? null}
          marketQuery={marketQuery}
          place={several && away ? placeShort(away.locationName) : null}
          research={research}
          tracked={tracked}
          limit={data.limit}
          swaps={swaps}
          canManage={canManage}
          configured={configured}
          baseHref={base}
          nowIso={now.toISOString()}
          dismissedList={dismissed}
        />
      )}

      {tab === "settings" &&
        (settings ? (
          <div className="flex flex-col gap-6">
            <SettingsView
              clientId={client.id}
              settings={settings}
              markets={md.markets}
              keywords={data.keywords.map((k) => ({ id: k.id, phrase: k.phrase }))}
              keywordMarkets={keywordMarkets}
              budget={budget}
              nowIso={now.toISOString()}
            />
            {servicesCard && <ServicesCard clientId={client.id} card={servicesCard} />}
            {scanOverview && (
              <ScanSettings
                clientId={client.id}
                overview={scanOverview}
                countryName={home ? countryName(home.countryIso) : null}
                connectionsHref={connectionsHref}
              />
            )}
            <SiteScanSettings clientId={client.id} settings={siteScan?.settings ?? null} />
          </div>
        ) : (
          <Notice tone="warning">The settings couldn&apos;t be created. Reload the page to try again.</Notice>
        ))}

      {(data.openRun || researchRunning || scanOverview?.open || (tab === "site" && (siteScan?.run?.state === "queued" || siteScan?.run?.state === "reading"))) && <OverviewRefresher every={15_000} />}
    </>
  )
}

function Notice({ tone, children }: { tone: "warning"; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "flex gap-3 rounded-lg border p-3 text-sm",
        tone === "warning" && "border-warning/30 bg-warning-soft",
      )}
    >
      <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
      <p>{children}</p>
    </div>
  )
}

function SetupNotice({ isAdmin }: { isAdmin: boolean }) {
  return (
    <div className="flex gap-3 rounded-lg border border-dashed p-4">
      <Plug className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
      <div className="flex flex-col gap-1 text-sm">
        <p className="font-medium">DataForSEO isn&apos;t connected yet</p>
        {isAdmin ? (
          <p className="text-muted-foreground">
            Add <code>DATAFORSEO_LOGIN</code> and <code>DATAFORSEO_PASSWORD</code> (the API login from
            the DataForSEO dashboard, not the website password) in <code>.env.local</code> and in
            DigitalOcean as Encrypted, Run Time variables. Restart the app, then come back here.
            Keywords can be added now; they&apos;re checked once it&apos;s connected.
          </p>
        ) : (
          <p className="text-muted-foreground">
            Ask an admin to connect DataForSEO. Keywords can be added now and are checked once
            it&apos;s connected.
          </p>
        )}
      </div>
    </div>
  )
}

function PageSkeleton() {
  return (
    <div className="flex flex-col gap-8">
      <Skeleton className="h-16 w-[420px] max-w-full" />
      <Skeleton className="h-9 w-80 rounded-lg" />
      <StatStripSkeleton count={4} />
      <Skeleton className="h-[420px] w-full rounded-lg" />
    </div>
  )
}
