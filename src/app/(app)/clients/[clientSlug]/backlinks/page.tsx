import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { Suspense } from "react"

import { StatStripSkeleton } from "@/components/common/stat-strip"
import { AccessGuard } from "@/components/layout/access-guard"
import { Skeleton } from "@/components/ui/skeleton"
import { AiSearchTab } from "@/features/backlinks/ai-search/components/ai-search-tab"
import { BacklinksHeader } from "@/features/backlinks/components/backlinks-header"
import { isMode, MODE_META, ModeTabs, type Mode } from "@/features/backlinks/components/mode-tabs"
import { SetupBar, SetupGate } from "@/features/backlinks/components/setup-panels"
import { SetupSheet } from "@/features/backlinks/components/setup-sheet"
import { StandardSearch } from "@/features/backlinks/components/standard-search"
import { ManualSearch } from "@/features/backlinks/manual/components/manual-search"
import { GoalLine } from "@/features/backlinks/links/components/goal-line"
import { LinkKindTabs } from "@/features/backlinks/links/components/link-kind-tabs"
import { LinkReport } from "@/features/backlinks/links/components/link-report"
import { ManualWeekly } from "@/features/backlinks/links/components/manual-weekly"
import { WeeklyTab } from "@/features/backlinks/links/components/weekly-tab"
import { isLinksKind, type LinksKind } from "@/features/backlinks/links/constants"
import { getLinkTabCounts } from "@/features/backlinks/links/queries"
import { getBacklinkSetup } from "@/features/backlinks/setup"
import { getClientBySlug } from "@/features/clients/queries"
import { getCurrentMember } from "@/lib/auth"
import { clientHref, findClientSection } from "@/lib/navigation"

export const metadata: Metadata = { title: "Backlinks" }

type Props = PageProps<"/clients/[clientSlug]/backlinks">

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

export default function BacklinksPage({ params, searchParams }: Props) {
  return (
    <div className="flex flex-col gap-8">
      <Suspense fallback={null}>
        <AccessGuard item={findClientSection("backlinks")!} />
      </Suspense>
      <Suspense fallback={<PageSkeleton />}>
        <Content params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

/**
 * The Backlinks page frame (docs/plans/backlinks/12-shared-setup.md): one header, the shared
 * backlink setup (strategy brief + places) and the three searches (?mode=). Every search reads the
 * setup; until it is complete they are locked and nothing else is loaded. Under each search,
 * ?links= switches between One-time and Weekly (13-one-time-and-weekly-links.md). The Link report
 * (?mode=report) only shows and keeps live links, so it opens without the setup.
 */
async function Content({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const [{ clientSlug }, search, member] = await Promise.all([params, searchParams, getCurrentMember()])
  const client = await getClientBySlug(clientSlug)
  if (!client) notFound()

  const rawMode = one(search.mode)
  const mode: Mode = isMode(rawMode) ? rawMode : "standard"
  const rawLinks = one(search.links)
  const links: LinksKind = isLinksKind(rawLinks) ? rawLinks : "onetime"
  const base = clientHref(client.slug, "backlinks")
  const setup = await getBacklinkSetup(client, member.role)
  const nowIso = new Date().toISOString()

  if (rawMode === "report") {
    return (
      <LinkReport
        client={{ id: client.id, name: client.name }}
        member={{ role: member.role }}
        base={base}
        search={search}
        chrome={
          <div className="flex flex-col gap-3">
            <Suspense fallback={<Skeleton className="h-9 w-full rounded-lg" />}>
              <GoalLine clientId={client.id} />
            </Suspense>
            <ModeTabs base={base} mode="report" locked={!setup.complete} />
            {!setup.complete && (
              <p className="text-[13px] text-muted-foreground">
                The searches open when the backlink setup is done.{" "}
                <Link href={base} className="text-brand hover:underline">
                  Finish the setup
                </Link>
              </p>
            )}
          </div>
        }
      />
    )
  }

  const sheet = (
    <SetupSheet
      clientId={client.id}
      clientName={client.name}
      nowIso={nowIso}
      data={{
        brief: setup.brief,
        draft: setup.draft,
        ideasText: setup.ideasText,
        targets: setup.targets,
        suggestions: setup.suggestions,
        missing: setup.missing,
        canEditBrief: setup.canEditBrief,
        canEditPlaces: setup.canEditPlaces,
        defaultCountry: setup.defaultCountry,
      }}
    />
  )

  if (!setup.complete) {
    return (
      <>
        <BacklinksHeader clientName={client.name} description="Set up how this client should be found, then pick a way to find backlinks" />
        <SetupGate setup={setup} clientName={client.name} />
        <ModeTabs base={base} mode={mode} locked />
        {sheet}
      </>
    )
  }

  const counts = await getLinkTabCounts(client.id, mode)
  const chrome = (
    <>
      <div className="flex flex-col gap-3">
        <SetupBar setup={setup} />
        <Suspense fallback={<Skeleton className="h-9 w-full rounded-lg" />}>
          <GoalLine clientId={client.id} />
        </Suspense>
      </div>
      <div className="flex flex-col gap-4">
        <ModeTabs base={base} mode={mode} links={links} />
        <LinkKindTabs base={base} mode={mode} links={links} counts={counts} />
      </div>
      {sheet}
    </>
  )

  if (links === "weekly" && mode === "manual") {
    return (
      <ManualWeekly
        client={{ id: client.id, name: client.name }}
        member={{ id: member.id, role: member.role }}
        base={base}
        search={search}
        chrome={chrome}
      />
    )
  }
  if (links === "weekly" && mode !== "manual") {
    return (
      <WeeklyTab
        client={{ id: client.id, name: client.name, stage: client.stage }}
        member={{ role: member.role }}
        setup={setup}
        mode={mode}
        tab={one(search.tab)}
        base={base}
        chrome={chrome}
      />
    )
  }
  if (mode === "ai") {
    return <AiSearchTab client={client} member={member} base={base} setup={setup} chrome={chrome} />
  }
  if (mode === "manual") {
    return (
      <ManualSearch
        client={{ id: client.id, slug: client.slug, name: client.name }}
        member={{ id: member.id, role: member.role }}
        search={search}
        setup={setup}
        chrome={chrome}
        description={MODE_META.manual.caption}
      />
    )
  }
  return (
    <StandardSearch
      client={{ id: client.id, name: client.name, stage: client.stage }}
      member={{ role: member.role }}
      search={search}
      setup={setup}
      base={base}
      chrome={chrome}
    />
  )
}

function PageSkeleton() {
  return (
    <div className="flex flex-col gap-8">
      <Skeleton className="h-16 w-[420px] max-w-full" />
      <Skeleton className="h-16 w-full rounded-lg" />
      <StatStripSkeleton count={4} />
      <Skeleton className="h-[420px] w-full rounded-lg" />
    </div>
  )
}
