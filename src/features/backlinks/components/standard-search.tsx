import { Link2, Plug } from "@/components/icons"
import type { ReactNode } from "react"

import { StatStrip, type StatItem } from "@/components/common/stat-strip"
import { hasDataForSeo } from "@/lib/env.server"
import { formatNumber } from "@/lib/format"
import { can, type AppRole } from "@/lib/roles"
import { getAccountBalances } from "../accounts"
import { REVIEW_CAP, TAB_LABELS, TABS, tabOf, type Tab } from "../constants"
import { getBacklinksData } from "../queries"
import { getRunHistory } from "../run-history"
import type { BacklinkSetup } from "../setup"
import { BacklinksHeader } from "./backlinks-header"
import { CheckStrengthButton } from "./backlink-dialogs"
import { BacklinksView } from "./backlinks-view"
import { RunHistoryPanel } from "./run-history-panel"
import {
  HowItWorks,
  StandardFindButton,
  StandardRunActions,
  StandardRunStatus,
  type StandardRunProps,
} from "./standard-run"

/**
 * The Standard Search tab: Google searches built from the shared backlink setup (brief × places),
 * sorted by the setup into One-time (this tab) and Weekly (links/components/weekly-tab). The brief and places come from `setup`
 * (docs/plans/backlinks/12-shared-setup.md); the page only renders this once the setup is complete.
 */

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

export async function StandardSearch({
  client,
  member,
  search,
  setup,
  base,
  chrome,
}: {
  client: { id: string; name: string; stage: string }
  member: { role: AppRole }
  search: Record<string, string | string[] | undefined>
  setup: BacklinkSetup
  base: string
  /** The setup bar and the tabs, drawn under this tab's header. */
  chrome: ReactNode
}) {
  const configured = hasDataForSeo()
  const canReview = can(member.role, "backlinks.review")
  const canStrength = can(member.role, "backlinks.strength")
  const canLibrary = can(member.role, "backlinks.library")
  const isAdmin = can(member.role, "integrations.manage")

  const rawTab = one(search.tab) as Tab | undefined
  const tab: Tab = rawTab && TABS.includes(rawTab) ? rawTab : "review"
  const [data, history, accounts] = await Promise.all([
    getBacklinksData(client.id),
    getRunHistory(client.id),
    getAccountBalances(isAdmin),
  ])
  const { places, run } = data
  const { quota } = run
  const controls: StandardRunProps = { client, role: member.role, setup, run }

  const count = (t: Tab) => places.filter((p) => tabOf(p) === t).length
  const workable = places.filter((p) => p.status === "pending_review" || p.status === "approved")
  const targets = setup.targets
  const activeTargets = targets.filter((t) => t.active)
  const labels = Object.fromEntries(targets.map((t) => [t.id, t.label]))
  const listOf = (names: string[]) =>
    names.length <= 3 ? names.join(", ") : `${names.slice(0, 3).join(", ")} and ${names.length - 3} more`

  const strengthBlocked = !configured
    ? "DataForSEO isn't connected yet."
    : quota?.access === "denied"
      ? "Backlinks API access isn't active on the DataForSEO account. An admin can turn it on in DataForSEO."
      : quota?.strengthRunning
        ? "A strength check is running now."
        : quota?.budgetProblem
          ? quota.budgetProblem
          : null

  // Runs, dates and costs live in "Runs and costs" at the bottom of the page.
  const describe = activeTargets.length
    ? `Places to get listed, found by Google searches in ${listOf(activeTargets.map((t) => t.label))}`
    : "Places to get listed, found by Google searches in the places you choose"

  const stats: StatItem[] = TABS.map((t) => ({
    key: t,
    label: TAB_LABELS[t],
    count: count(t),
    href: `${base}?tab=${t}`,
    selected: tab === t,
    tone: t === "review" ? "warning" : t === "approved" ? "success" : undefined,
    note:
      t === "review"
        ? count("review") > 0
          ? `${formatNumber(count("review"))} worth your time, best first`
          : "Best first"
        : t === "more"
          ? "Kept, outside the top list"
          : t === "basics"
            ? "Listings every client like this needs"
            : t === "approved"
              ? `Plan: ${formatNumber(data.target)} a month`
              : t === "hidden"
                ? "Filtered out, with the reason"
                : undefined,
  }))

  return (
    <>
      <BacklinksHeader
        clientName={client.name}
        description={describe}
        actions={
          <>
            {canStrength && workable.length > 0 && (
              <CheckStrengthButton clientId={client.id} ids={null} disabledReason={strengthBlocked} />
            )}
            <StandardRunActions {...controls} />
          </>
        }
      />
      {chrome}

      {!configured && <SetupNotice isAdmin={isAdmin} />}

      <StandardRunStatus {...controls} />

      {places.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed p-5 text-sm">
          <Link2 className="size-4 text-muted-foreground" aria-hidden />
          <div className="flex flex-col gap-1">
            <p className="font-medium">No places yet</p>
            <p className="max-w-[68ch] text-muted-foreground">
              Find places searches Google with the client&apos;s topics, services and places ({quota?.maxSearches ?? 60}{" "}
              searches at most; you see the list and the cost first). Up to {REVIEW_CAP} sites that match the setup land
              here with a reason each.
            </p>
          </div>
          <StandardFindButton {...controls} />
        </div>
      ) : (
        <>
          <StatStrip items={stats} label="Backlink places by status" />
          <BacklinksView
            key={tab}
            places={places}
            tab={tab}
            clientId={client.id}
            target={data.target}
            canReview={canReview}
            canStrength={canStrength}
            canForce={canLibrary}
            canLibrary={canLibrary}
            strengthBlocked={strengthBlocked}
            placeLabels={labels}
            initialPlace={one(search.place) ?? null}
          />
          <HowItWorks />
        </>
      )}

      {history && (history.entries.length > 0 || places.length > 0) && (
        <RunHistoryPanel history={history} accounts={accounts} nowIso={new Date().toISOString()} />
      )}

    </>
  )
}

function SetupNotice({ isAdmin }: { isAdmin: boolean }) {
  return (
    <div className="flex gap-3 rounded-lg border border-dashed p-4">
      <Plug className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
      <div className="flex flex-col gap-1 text-sm">
        <p className="font-medium">DataForSEO isn&apos;t connected yet</p>
        <p className="text-muted-foreground">
          {isAdmin
            ? "Add DATAFORSEO_LOGIN and DATAFORSEO_PASSWORD on the server (see Rankings), then come back here. Places already found can still be reviewed."
            : "Ask an admin to connect DataForSEO. Places already found can still be reviewed."}
        </p>
      </div>
    </div>
  )
}
