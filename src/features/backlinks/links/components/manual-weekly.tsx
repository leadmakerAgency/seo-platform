import Link from "next/link"
import type { ReactNode } from "react"

import { StatStrip, type StatItem } from "@/components/common/stat-strip"
import { agencyToday } from "@/lib/dates"
import { formatNumber } from "@/lib/format"
import { can, type AppRole } from "@/lib/roles"
import { cn } from "@/lib/utils"
import { BacklinksHeader } from "../../components/backlinks-header"
import { linksHref } from "../../components/mode-tabs"
import { weeklyMarks } from "../../manual/match"
import {
  isWeeklyList,
  listsOf,
  WEEKLY_LIST_LABELS,
  weeklyListOf,
  WORK_TAB_LABELS,
  WORK_TABS,
  type PostSiteStatus,
  type WeeklyList,
  type WorkTab,
  GUIDE_HREF,
} from "../constants"
import {
  getPinsToAdd,
  getSharePages,
  getWeeklyCatalog,
  getWeeklyPosts,
  getWeeklySites,
  getWeeklyWorkOptions,
  type PinToAdd,
  type WeeklyPost,
  type WeeklySite,
} from "../queries"
import type { SharePage } from "../plan"
import { liveLinkKey } from "../url"
import { lastPosted, weekFrom } from "../week"
import { AddWeeklySite } from "./add-weekly-site"
import { WeekView } from "./week-view"
import { WeeklyCatalog } from "./weekly-catalog"
import { WeeklyView } from "./weekly-view"

/**
 * Manual Search → Weekly (?mode=manual&links=weekly): where the posting happens. Four small tabs
 * (?tab=): the week's posts, every approved site, the catalog's weekly sites and a site added by
 * hand (plan 13, 4.2b and Phase 5).
 */

type Search = Record<string, string | string[] | undefined>
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)
type Options = Awaited<ReturnType<typeof getWeeklyWorkOptions>>
type Catalog = Awaited<ReturnType<typeof getWeeklyCatalog>>

type Props = {
  client: { id: string; name: string }
  member: { id: string; role: AppRole }
  base: string
  search: Search
  chrome: ReactNode
}

const isWorkTab = (v: string | undefined): v is WorkTab => (WORK_TABS as readonly string[]).includes(v ?? "")

export async function ManualWeekly(props: Props) {
  const tab = one(props.search.tab)
  const needsCatalog = tab === "catalog" || (tab === "add" && Boolean(one(props.search.on)))
  const onWeek = !isWorkTab(tab) || tab === "week"
  const [sites, posts, options, catalog, pages] = await Promise.all([
    getWeeklySites(props.client.id),
    getWeeklyPosts(props.client.id),
    getWeeklyWorkOptions(props.client.id),
    needsCatalog ? getWeeklyCatalog(props.client.id) : null,
    onWeek ? getSharePages(props.client.id) : [],
  ])
  const known = new Set(posts.flatMap((p) => liveLinkKey(p.liveUrl) ?? []))
  const pins = onWeek ? await getPinsToAdd(props.client.id, options.website, known) : []
  return (
    <ManualWeeklyContent
      {...props}
      sites={sites}
      posts={posts}
      pages={pages}
      pins={pins}
      options={options}
      catalog={catalog}
      today={agencyToday()}
    />
  )
}

export function ManualWeeklyContent({
  client,
  member,
  base,
  search,
  chrome,
  sites,
  posts,
  pages,
  pins,
  options,
  catalog,
  today,
}: Props & {
  sites: WeeklySite[]
  posts: WeeklyPost[]
  pages: SharePage[]
  pins: PinToAdd[]
  options: Options
  catalog: Catalog | null
  today: string
}) {
  const canWork = can(member.role, "backlinks.weekly")
  const raw = one(search.tab)
  const tabs = WORK_TABS.filter((t) => t !== "add" || canWork)
  const tab: WorkTab = isWorkTab(raw) && tabs.includes(raw) ? raw : "week"
  const root = linksHref(base, "manual", "weekly")
  const href = (t: WorkTab) => `${root}&tab=${t}`

  const rows = sites.flatMap((site) => {
    const list = weeklyListOf(site, "manual")
    return list ? [{ list, site }] : []
  })
  const count = (l: WeeklyList) => rows.filter((r) => r.list === l).length
  const mine = rows.map((r) => r.site)

  return (
    <>
      <BacklinksHeader
        clientName={client.name}
        description="The sites and topic places where this client posts every week"
      />
      {chrome}
      <nav aria-label="Weekly work" className="-mb-2 border-b">
        <ul className="flex flex-wrap gap-x-5">
          {tabs.map((t) => (
            <li key={t}>
              <Link
                href={href(t)}
                scroll={false}
                aria-current={t === tab ? "page" : undefined}
                className={cn(
                  "inline-flex h-9 items-center gap-1.5 border-b-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/35",
                  t === tab
                    ? "border-primary font-medium text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {WORK_TAB_LABELS[t]}
                {t === "sites" && (
                  <span className="text-xs text-muted-foreground tabular-nums">{formatNumber(count("approved"))}</span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {tab === "week" && (
        <WeekView
          clientId={client.id}
          href={href("week")}
          week={weekFrom(one(search.week), today)}
          today={today}
          posts={posts}
          sites={sites}
          pages={pages}
          pins={pins}
          logins={options.logins}
          members={options.members}
          who={usualPerson(posts, options, member.id)}
          memberId={member.id}
          website={options.website}
          target={options.target}
          canWork={canWork}
        />
      )}
      {tab === "sites" && (
        <MySites
          clientId={client.id}
          href={href("sites")}
          list={one(search.list)}
          rows={rows}
          count={count}
          posts={posts}
          options={options}
          today={today}
          canWork={canWork}
          addHref={href("catalog")}
        />
      )}
      {tab === "catalog" && catalog && (
        <WeeklyCatalog
          clientId={client.id}
          clientName={client.name}
          rows={catalog.matches.map((match) => ({ match, fit: weeklyMarks(match, catalog.context).topicFit }))}
          taken={Object.fromEntries(
            sites.filter((s) => s.spaceKey === "").map((s): [string, PostSiteStatus] => [s.site, s.status]),
          )}
          addHref={href("add")}
          canWork={canWork}
        />
      )}
      {tab === "add" && (
        <AddWeeklySite
          key={one(search.on) ?? ""}
          clientId={client.id}
          sitesHref={href("sites")}
          from={platformFrom(catalog, one(search.on))}
        />
      )}

      {tab === "week" && mine.length > 0 && (
        <details className="rounded-lg border bg-card px-4 py-3 text-sm">
          <summary className="cursor-pointer font-medium marker:text-muted-foreground">How weekly links work</summary>
          <div className="mt-3 flex max-w-[72ch] flex-col gap-2 text-muted-foreground">
            <p>
              <span className="text-foreground">Each post is its own link.</span> The same site can be used again and
              again. A post counts once, when its live link is pasted and no other saved link has the same address.
            </p>
            <p>
              <span className="text-foreground">Rules first.</span> Read the site&apos;s rules before posting, write new
              text for each site, and post as someone from the business. The app never posts or makes accounts by itself.
            </p>
            <p>
              <span className="text-foreground">Mostly on-topic.</span> At least 60% of the week should be on sites about
              the client&apos;s subject. Those are the links Google and readers care about.
            </p>
            <p>
              <Link href={GUIDE_HREF} className="text-brand hover:underline">
                Open the full guide
              </Link>
            </p>
          </div>
        </details>
      )}
    </>
  )
}

/** Who did this client's posts last, else the VA with a task for the client, else the person looking. */
function usualPerson(posts: WeeklyPost[], options: Options, me: string): string | null {
  const active = new Set(options.members.map((m) => m.id))
  const last = posts.find((p) => p.assignedTo && active.has(p.assignedTo.id))?.assignedTo?.id
  return last ?? options.workers.find((id) => active.has(id)) ?? (active.has(me) ? me : null)
}

function platformFrom(catalog: Catalog | null, host: string | undefined) {
  const site = host ? catalog?.matches.find((m) => m.site.host === host)?.site : undefined
  return site ? { name: site.name, howTo: site.howTo, url: site.submitUrl || site.homeUrl } : null
}

function MySites({
  clientId,
  href,
  list: raw,
  rows,
  count,
  posts,
  options,
  today,
  canWork,
  addHref,
}: {
  clientId: string
  href: string
  list: string | undefined
  rows: { list: WeeklyList; site: WeeklySite }[]
  count: (l: WeeklyList) => number
  posts: WeeklyPost[]
  options: Options
  today: string
  canWork: boolean
  addHref: string
}) {
  if (rows.length === 0)
    return (
      <div className="flex flex-col items-start gap-1 rounded-lg border border-dashed p-5 text-sm">
        <p className="font-medium">No weekly sites yet</p>
        <p className="max-w-[68ch] text-muted-foreground">
          Sites you approve in Standard and AI Search land here, together with the ones{" "}
          <Link href={addHref} className="text-brand hover:underline">
            picked from the catalog
          </Link>{" "}
          or added by hand.
        </p>
      </div>
    )
  // Nothing waits "to decide" here unless a rejected listing was moved to Weekly.
  const lists = listsOf("manual").filter((l) => l !== "more" || count("more") > 0)
  const list: WeeklyList = isWeeklyList(raw) && lists.includes(raw) ? raw : lists[0]
  const stats: StatItem[] = lists.map((l) => ({
    key: l,
    label: l === "approved" ? "Active" : l === "more" ? "To decide" : WEEKLY_LIST_LABELS[l],
    count: count(l),
    href: `${href}&list=${l}`,
    selected: l === list,
    tone: l === "approved" ? "success" : undefined,
    note: l === "approved" ? "Where the client posts" : l === "paused" ? "Not posting there for now" : undefined,
  }))
  return (
    <>
      <StatStrip items={stats} label="Weekly sites by status" />
      <WeeklyView
        key={list}
        clientId={clientId}
        sites={rows.filter((r) => r.list === list).map((r) => r.site)}
        list={list}
        mode="manual"
        canWork={canWork}
        work={{ last: Object.fromEntries(lastPosted(posts)), today, logins: options.logins }}
      />
    </>
  )
}
