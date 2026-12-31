import type { ReactNode } from "react"

import { ShockwaveMark } from "@/components/brand/logo"
import { can, type AppRole } from "@/lib/roles"
import { getAccountBalances } from "../../accounts"
import { BacklinksHeader } from "../../components/backlinks-header"
import { RunHistoryPanel } from "../../components/run-history-panel"
import { getRunHistory } from "../../run-history"
import type { BacklinkSetup } from "../../setup"
import { getAiSearchData } from "../queries"
import { AiDossierCard } from "./ai-dossier-card"
import { AiInsightsCard } from "./ai-insights-card"
import { AiProspectsView } from "./ai-prospects-view"
import { aiBlocks, AiHowItWorks, AiRunButton, AiRunStatus, type AiRunProps } from "./ai-run"
import { CompetitorsCard } from "./competitors-card"

/**
 * The One-time tab of Shockwave AI Search (Backlinks, ?mode=ai). Plan §7. The brief and the places come from
 * the shared backlink setup (docs/plans/backlinks/12-shared-setup.md), edited in the setup sheet.
 */
export async function AiSearchTab({
  client,
  member,
  setup,
  chrome,
}: {
  client: { id: string; name: string; stage: string }
  member: { role: AppRole }
  base: string
  setup: BacklinkSetup
  /** The setup bar and the tabs, drawn under this tab's header. */
  chrome: ReactNode
}) {
  const isAdmin = can(member.role, "integrations.manage")
  const canDiscover = can(member.role, "backlinks.discover")
  const canReview = can(member.role, "backlinks.review")
  // Admins and managers can force a fresh pull of competitor link data.
  const canRefresh = can(member.role, "backlinks.library")
  const nowIso = new Date().toISOString()
  const [data, history, accounts] = await Promise.all([
    getAiSearchData(client.id),
    getRunHistory(client.id),
    getAccountBalances(isAdmin),
  ])
  const { brief, targets } = setup
  const { quota } = data
  const clientId = client.id
  const open = quota?.openRun ?? null
  const labels = Object.fromEntries(targets.map((t) => [t.id, t.label]))
  const run: AiRunProps = { client, role: member.role, setup, quota, feed: data.feed }
  const activeCompetitors = (quota?.competitors ?? []).filter((c) => c.active).map((c) => c.domain)
  const last = quota?.lastRun
  const hasResults = data.prospects.length > 0

  return (
    <>
      <BacklinksHeader
        clientName={client.name}
        description="Shockwave AI researches where this client should get listed, from the backlink setup"
        actions={<AiRunButton {...run} />}
      />
      {chrome}

      {quota && (
        <CompetitorsCard
          key={(quota.competitors ?? []).map((c) => `${c.domain}:${c.active ? 1 : 0}`).join("|")}
          clientId={clientId}
          quota={quota}
          canEdit={canDiscover}
          canRefresh={canRefresh}
          disabledReason={aiBlocks(run).gap}
        />
      )}

      <AiRunStatus {...run} tab="onetime" />
      {!open && last?.status === "done" && typeof last.counts.gap_note === "string" && (
        <p className="-mt-4 text-[13px] text-muted-foreground">Competitor backlinks: {last.counts.gap_note}</p>
      )}

      {data.dossier && (
        <AiDossierCard data={data.dossier} briefVersion={brief?.version ?? null} nowIso={nowIso} />
      )}

      {data.insights && <AiInsightsCard insights={data.insights} />}

      {hasResults ? (
        <AiProspectsView
          prospects={data.prospects}
          placeLabels={labels}
          canReview={canReview}
          competitors={data.insights?.competitors.length ? data.insights.competitors : activeCompetitors}
        />
      ) : (
        !open && (
          <div className="relative overflow-hidden rounded-xl border border-dashed bg-card">
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 [background-image:radial-gradient(var(--color-border)_1px,transparent_1px)] [background-size:16px_16px] [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)]"
            />
            <div className="relative flex flex-col items-center gap-3 px-6 py-12 text-center">
              <span className="flex size-12 items-center justify-center rounded-xl border bg-card shadow-xs">
                <ShockwaveMark className="h-7" />
              </span>
              <div className="flex max-w-lg flex-col gap-1.5">
                <h2 className="text-[15px] leading-[22px] font-semibold">No AI research yet</h2>
                <p className="text-sm text-muted-foreground">
                  Shockwave AI reads the client, finds the searches its buyers make in each place, studies who ranks,
                  researches best-of lists, directories, associations, press, podcasts and communities, checks every
                  page, and picks up to 30 that match the setup, each with evidence and a reason. It can fill the Weekly
                  tab in the same run.
                </p>
              </div>
            </div>
          </div>
        )
      )}

      <AiHowItWorks />
      {history && history.entries.length > 0 && <RunHistoryPanel history={history} accounts={accounts} nowIso={nowIso} />}
    </>
  )
}
