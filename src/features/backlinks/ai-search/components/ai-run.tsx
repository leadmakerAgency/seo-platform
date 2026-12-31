import type { ReactNode } from "react"

import { OverviewRefresher } from "@/features/overview/components/overview-refresher"
import { hasAnthropicKey } from "@/lib/env.server"
import { can, type AppRole } from "@/lib/roles"
import { Notice } from "../../components/standard-run"
import type { BacklinkSetup } from "../../setup"
import type { AiFeedItem, AiQuota } from "../queries"
import { RunAiSearchButton } from "./ai-run-dialog"
import { AiRunProgress } from "./ai-run-progress"

/**
 * Shockwave AI Search's own controls: the run button, the run in progress and the notices. One run
 * can fill both tabs, so One-time and Weekly show the same ones.
 */

export type AiRunProps = {
  client: { id: string; stage: string }
  role: AppRole
  setup: BacklinkSetup
  quota: AiQuota | null
  feed: AiFeedItem[]
}

/** What stops any AI run now; Competitor backlinks has its own monthly limit. */
export function aiBlocks({ client, setup, quota }: Pick<AiRunProps, "client" | "setup" | "quota">) {
  const any = !hasAnthropicKey()
    ? "Claude isn't connected yet. An admin adds ANTHROPIC_API_KEY on the server."
    : client.stage === "paused" || client.stage === "churned"
      ? "This client is paused or has left."
      : quota?.openRun
        ? "An AI search is running now."
        : quota?.standardRunning
          ? "A Standard Search is running. Wait for it to finish."
          : setup.missing.length
            ? `${setup.missing.join(". ")}.`
            : (quota?.budgetProblem ?? null)
  return {
    gap: any,
    search: any ?? (quota && quota.used >= quota.limit ? `This client has used its ${quota.limit} AI searches this month.` : null),
  }
}

export function AiRunButton(props: AiRunProps) {
  const { client, role, setup, quota } = props
  if (!can(role, "backlinks.discover")) return null
  return (
    <RunAiSearchButton
      clientId={client.id}
      targets={setup.targets}
      brief={setup.brief}
      maxSearches={quota?.maxWebSearches ?? 80}
      searchPrice={quota?.webSearchPrice ?? 0.01}
      maxRunUsd={quota?.maxRunUsd ?? 4}
      disabledReason={aiBlocks(props).search}
      hasRun={Boolean(quota?.lastRun)}
      gap={
        quota
          ? {
              competitors: quota.competitors.filter((c) => c.active).length,
              maxSites: quota.gapMaxSites,
              fallback: quota.gapFallback,
              unavailable: null,
            }
          : null
      }
    />
  )
}

/** The run in progress, or what the last one left to say. */
export function AiRunStatus({ tab, ...props }: AiRunProps & { tab: "onetime" | "weekly" }): ReactNode {
  const { quota, setup, role, feed } = props
  const open = quota?.openRun ?? null
  if (open) {
    const labels = new Map(setup.targets.map((t) => [t.id, t.label]))
    return (
      <>
        <AiRunProgress
          run={open}
          places={open.targetIds.map((id) => labels.get(id)).filter((l): l is string => Boolean(l))}
          feed={feed}
          showCost={can(role, "integrations.manage")}
        />
        <OverviewRefresher every={5_000} />
      </>
    )
  }
  const last = quota?.lastRun
  // Saved results picked with an older brief: they may no longer fit (plan 13, 4.8 step 7).
  const version = tab === "weekly" ? quota?.weeklyVersion : quota?.onetimeVersion
  const changed = Boolean(setup.brief && version && version < setup.brief.version)
  return (
    <>
      {last?.status === "failed" && (
        <Notice>
          The last {last.kind === "competitors" ? "competitor backlinks search" : "AI search"} didn&apos;t finish
          {last.error ? `: ${last.error}` : "."} Places found before it stopped are kept.
        </Notice>
      )}
      {changed && (
        <Notice>
          The setup changed since the last AI search. The next one looks for what the new setup asks, and checks the
          places still waiting here against it.
        </Notice>
      )}
      {last?.status === "done" && Boolean(last.counts.capped) && (
        <p className="-mt-4 text-[13px] text-muted-foreground">
          The last run stopped some research at its cost or search limit; the best of what it found is below.
        </p>
      )}
    </>
  )
}

export function AiHowItWorks() {
  const steps = [
    ["Read the client", "Its website, profile and the setup's strategy brief, into a short dossier, with the words its buyers use."],
    ["Where to rank", "The searches buyers make in each of the setup's places, in the local language, who ranks for them and who competes."],
    [
      "Research One-time sites",
      "Best-of lists, directories, associations, press, review sites, podcasts, partners, lists that feature competitors, and pages that mention the client.",
    ],
    [
      "Research Weekly sites",
      "Topic places inside big sites (subreddits, Quora Spaces, groups, publications), forums, blogs that take contributors, places where buyers ask questions, and places where competitors already have links.",
    ],
    ["Check pages", "Every page is opened: is it live, is there a way in, are links followed, any red flags. For Weekly also its rules page and one recent post."],
    [
      "Relevance comes first",
      "Each site must match a topic, buyer or place from the setup. One that matches nothing, or is made for another country, goes to Hidden with the reason; a strong site can't make up for that.",
    ],
    ["Top lists", "Up to 30 in each tab, best first, never filled up with weak ones. The rest is in More."],
    [
      "Weekly verdicts",
      "Post here: on topic, and we read that a business may post there. OK: usable, with a doubt to check. Avoid: off topic, against the rules, or sells links. Big sites like Reddit and Quora don't let us open their pages, so they are never more than OK until a person looks.",
    ],
    [
      "Competitor backlinks",
      "Optional, or on its own: the sites that link to the top 5 competitors but not the client (DataForSEO link data), ranked by how many competitors share them. Each linking page is opened to check the link is still there.",
    ],
  ]
  return (
    <details className="group rounded-lg border bg-card px-4 py-3 text-sm">
      <summary className="cursor-pointer font-medium marker:text-muted-foreground">How Shockwave AI Search works</summary>
      <ol className="mt-3 flex max-w-[76ch] flex-col gap-2 text-muted-foreground">
        {steps.map(([t, d], i) => (
          <li key={t} className="flex gap-2">
            <span className="font-mono text-xs leading-5 text-foreground tabular-nums">{i + 1}.</span>
            <span>
              <span className="text-foreground">{t}.</span> {d}
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-3 max-w-[76ch] text-xs text-muted-foreground">
        AI only: Claude Haiku with web search and our own page checks. Nothing is submitted or posted anywhere. Approving
        a place adds it to the client&apos;s list, shared with Standard Search.
      </p>
    </details>
  )
}
