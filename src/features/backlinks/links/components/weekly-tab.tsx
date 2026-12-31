import { Repeat } from "@/components/icons"
import Link from "next/link"
import type { ReactNode } from "react"

import { StatStrip, type StatItem } from "@/components/common/stat-strip"
import { Button } from "@/components/ui/button"
import { formatNumber } from "@/lib/format"
import { can, type AppRole } from "@/lib/roles"
import { BacklinksHeader } from "../../components/backlinks-header"
import { linksHref, MODE_META, type Mode } from "../../components/mode-tabs"
import {
  HowItWorks,
  StandardFindButton,
  StandardRunActions,
  StandardRunStatus,
  type StandardRunProps,
} from "../../components/standard-run"
import { getRunState, type RunState } from "../../queries"
import type { BacklinkSetup } from "../../setup"
import { isWeeklyList, listsOf, WEEKLY_LIST_LABELS, weeklyListOf, type WeeklyList } from "../constants"
import { getWeeklySites, type WeeklySite } from "../queries"
import { AddWeeklySiteButton } from "./weekly-dialogs"
import { WeeklyView } from "./weekly-view"

/**
 * The Weekly tab of a search (?links=weekly): the sites where the client can post something new
 * again and again. Standard and AI Search show what that search found; Manual Search shows every
 * approved site, because that is where the posting happens (plan 13, 4.2 and 4.2b).
 */

const DESCRIPTION: Record<Mode, string> = {
  standard: "Sites found by Google searches where this client can post again and again",
  ai: "Sites found by Shockwave AI where this client can post again and again",
  manual: "The sites and topic places where this client posts every week",
}

const NOTES: Partial<Record<WeeklyList, string>> = {
  review: "Best first",
  more: "Kept, outside the top list",
  approved: "Also in Manual Search",
  paused: "Not posting there for now",
  hidden: "Filtered out, with the reason",
}

type Props = {
  client: { id: string; name: string; stage: string }
  setup: BacklinkSetup
  member: { role: AppRole }
  mode: Mode
  /** ?tab= from the URL. */
  tab: string | undefined
  base: string
  /** The setup bar and the tabs, drawn under the header. */
  chrome: ReactNode
}

export async function WeeklyTab(props: Props) {
  const [sites, run] = await Promise.all([
    getWeeklySites(props.client.id),
    props.mode === "standard" ? getRunState(props.client.id) : null,
  ])
  return <WeeklyTabContent {...props} sites={sites} run={run} />
}

export function WeeklyTabContent({
  client,
  member,
  mode,
  tab,
  base,
  chrome,
  sites,
  setup,
  run,
}: Props & { sites: WeeklySite[]; run: RunState | null }) {
  const controls: StandardRunProps | null = run && { client, role: member.role, setup, run }
  const canWork = can(member.role, "backlinks.weekly")
  const rows = sites.flatMap((site) => {
    const list = weeklyListOf(site, mode)
    return list ? [{ list, site }] : []
  })
  const count = (l: WeeklyList) => rows.filter((r) => r.list === l).length

  // Manual Search has nothing "to decide" unless a rejected listing was moved here.
  const lists = listsOf(mode).filter((l) => mode !== "manual" || l !== "more" || count("more") > 0)
  const list: WeeklyList = isWeeklyList(tab) && lists.includes(tab) ? tab : lists[0]
  const href = (l: WeeklyList) => `${linksHref(base, mode, "weekly")}&tab=${l}`
  const label = (l: WeeklyList) => (mode === "manual" && l === "more" ? "To decide" : WEEKLY_LIST_LABELS[l])

  const waiting = count("review")
  const stats: StatItem[] = lists.map((l) => ({
    key: l,
    label: label(l),
    count: count(l),
    href: href(l),
    selected: l === list,
    tone: l === "review" ? "warning" : l === "approved" ? "success" : undefined,
    note:
      mode === "manual"
        ? l === "approved"
          ? "Where the client posts"
          : l === "more"
            ? undefined
            : NOTES[l]
        : l === "review" && waiting > 0
          ? `${formatNumber(waiting)} worth your time, best first`
          : NOTES[l],
  }))

  return (
    <>
      <BacklinksHeader
        clientName={client.name}
        description={DESCRIPTION[mode]}
        actions={
          controls ? (
            <StandardRunActions {...controls} />
          ) : mode === "manual" && canWork ? (
            <AddWeeklySiteButton clientId={client.id} />
          ) : null
        }
      />
      {chrome}
      {controls && <StandardRunStatus {...controls} />}

      {rows.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed p-5 text-sm">
          <Repeat className="size-4 text-muted-foreground" aria-hidden />
          <div className="flex flex-col gap-1">
            <p className="font-medium">No weekly sites yet</p>
            <p className="max-w-[68ch] text-muted-foreground">
              {mode === "manual"
                ? "Add a site or a topic place where this client can post again and again: a forum about its subject, a subreddit, a Quora Space, a Pinterest board, a blog that takes articles."
                : mode === "standard"
                  ? "Find places searches Google for forums, subreddits, groups, Quora Spaces and blogs about the client's topics. Up to 30 that match the setup land here with a reason each."
                  : `${MODE_META[mode].label} doesn't fill this list yet: what it finds goes to One-time. If a place there takes new posts again and again, open it and choose Move to Weekly.`}
            </p>
          </div>
          {controls ? (
            <StandardFindButton {...controls} />
          ) : (
            canWork &&
            (mode === "manual" ? (
              <AddWeeklySiteButton clientId={client.id} />
            ) : (
              <Button asChild variant="outline">
                <Link href={linksHref(base, "manual", "weekly")} scroll={false}>
                  Add one by hand
                </Link>
              </Button>
            ))
          )}
        </div>
      ) : (
        <>
          <StatStrip items={stats} label="Weekly sites by status" />
          <WeeklyView
            key={`${mode}-${list}`}
            clientId={client.id}
            sites={rows.filter((r) => r.list === list).map((r) => r.site)}
            list={list}
            mode={mode}
            canWork={canWork}
          />
          {controls && <HowItWorks />}
        </>
      )}
    </>
  )
}
