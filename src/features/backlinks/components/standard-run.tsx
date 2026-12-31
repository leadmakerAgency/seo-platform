import { CircleAlert } from "@/components/icons"
import type { ReactNode } from "react"

import { OverviewRefresher } from "@/features/overview/components/overview-refresher"
import { hasDataForSeo } from "@/lib/env.server"
import { can, type AppRole } from "@/lib/roles"
import { REVIEW_CAP } from "../constants"
import type { RunState } from "../queries"
import type { BacklinkSetup } from "../setup"
import { FindPlacesButton, RerankButton } from "./backlink-dialogs"
import { RunProgress } from "./run-progress"

/**
 * Standard Search's own controls: Find places, Re-rank, the run in progress and the notices. One
 * run fills both tabs, so One-time and Weekly show the same ones.
 */

export type StandardRunProps = {
  client: { id: string; stage: string }
  role: AppRole
  setup: BacklinkSetup
  run: RunState
}

function blocks({ client, setup, run }: StandardRunProps) {
  const { quota } = run
  const find = !hasDataForSeo()
    ? "DataForSEO isn't connected yet."
    : client.stage === "paused" || client.stage === "churned"
      ? "This client is paused or has left."
      : quota?.openRun
        ? "A search is running now."
        : setup.missing.length
          ? `${setup.missing.join(". ")}.`
          : quota?.budgetProblem
            ? quota.budgetProblem
            : quota && quota.used >= quota.limit
              ? `This client has used its ${quota.limit} searches this month.`
              : null
  const rerank = !setup.brief
    ? "Fill in the strategy brief first."
    : quota?.openRun
      ? "A search is running now."
      : !run.lastDone
        ? "Nothing found yet to rank."
        : null
  return { find, rerank }
}

export function StandardFindButton(props: StandardRunProps) {
  const { client, role, setup, run } = props
  if (!can(role, "backlinks.discover") || !run.quota) return null
  return (
    <FindPlacesButton
      clientId={client.id}
      targets={setup.targets}
      maxSearches={run.quota.maxSearches}
      disabledReason={blocks(props).find}
    />
  )
}

export function StandardRunActions(props: StandardRunProps) {
  return (
    <>
      {can(props.role, "backlinks.discover") && props.setup.brief && (
        <RerankButton clientId={props.client.id} disabledReason={blocks(props).rerank} />
      )}
      <StandardFindButton {...props} />
    </>
  )
}

/** The run in progress, or what the last one left to say. */
export function StandardRunStatus(props: StandardRunProps) {
  const { setup, run, role, client } = props
  const open = run.quota?.openRun ?? null
  if (open) {
    const labels = new Map(setup.targets.map((t) => [t.id, t.label]))
    return (
      <>
        <RunProgress
          kind={open.kind}
          status={open.status}
          step={open.step}
          done={open.queries_done}
          total={open.queries_total}
          places={open.target_ids.map((id) => labels.get(id)).filter((l): l is string => Boolean(l))}
          startedAt={run.lastRun?.id === open.id ? run.lastRun.createdAt : null}
        />
        <OverviewRefresher every={5_000} />
      </>
    )
  }
  // Saved results sorted with an older brief: they may no longer fit (plan 13, 4.8 step 7).
  const changed = Boolean(
    setup.brief && run.lastDone && (run.lastDone.briefVersion ?? 0) < setup.brief.version,
  )
  return (
    <>
      {run.lastRun?.status === "failed" && (
        <Notice>The last search didn&apos;t finish{run.lastRun.error ? `: ${run.lastRun.error}` : "."}</Notice>
      )}
      {changed && (
        <Notice
          action={
            can(role, "backlinks.discover") ? (
              <RerankButton clientId={client.id} disabledReason={blocks(props).rerank} />
            ) : null
          }
        >
          The setup changed since the last search. Re-rank sorts what was found again with the new setup, without
          new searches.
        </Notice>
      )}
    </>
  )
}

export function Notice({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-warning/30 bg-warning-soft p-3 text-sm">
      <CircleAlert className="size-4 shrink-0 text-warning" aria-hidden />
      <p className="min-w-0 flex-1">{children}</p>
      {action}
    </div>
  )
}

export function HowItWorks() {
  return (
    <details className="group rounded-lg border bg-card px-4 py-3 text-sm">
      <summary className="cursor-pointer font-medium marker:text-muted-foreground">How the lists are picked</summary>
      <div className="mt-3 flex max-w-[72ch] flex-col gap-2 text-muted-foreground">
        <p>
          <span className="text-foreground">1. Searches from the setup.</span> Every search names one of the
          client&apos;s topics, services or places. One-time searches look for places to get listed; Weekly searches
          look for places to post on.
        </p>
        <p>
          <span className="text-foreground">2. Relevance comes first.</span> Claude reads each site against the
          setup and names the topic, buyers or place it matches. A site that matches nothing, or is made for another
          country, is Low and goes to Hidden with the reason. A strong site can&apos;t make up for that.
        </p>
        <p>
          <span className="text-foreground">3. The order.</span> Relevance, then how easy it is to get the link, then
          site strength (DataForSEO&apos;s Domain Rank, not Ahrefs DR). Sites with a spam score of 60 or more are left out of
          the top lists.
        </p>
        <p>
          <span className="text-foreground">4. A look at the weekly sites.</span> The page of each site in the Weekly
          top list is opened once: is it public, may Google list it, do links show? Some big sites refuse this, so
          they say &ldquo;Page not checked yet&rdquo;.
        </p>
        <p>
          Each top list holds up to {REVIEW_CAP} sites and is never filled up with weak ones. Re-rank sorts the saved
          results again with the current setup, without new searches.
        </p>
      </div>
    </details>
  )
}
