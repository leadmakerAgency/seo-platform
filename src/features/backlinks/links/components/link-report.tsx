import type { ReactNode } from "react"

import { agencyToday } from "@/lib/dates"
import { canAccess, findClientSection } from "@/lib/navigation"
import { can, type AppRole } from "@/lib/roles"
import { reportHref } from "../../components/mode-tabs"
import { hostOf } from "../paste"
import { getClientWebsite, getLinkImports, getReportLinks, REPORT_MAX, type LinkImport } from "../queries"
import { periodOf, type ReportLink } from "../sheet"
import { ReportView } from "./report-view"

/**
 * The Link report (?mode=report): the client's own weekly sheet inside Shockwave (plan 13, 4.3).
 * Live links from One-time and Weekly show up here by themselves; links made outside are pasted or
 * imported. ?view= is week, month or all, with ?week= or ?month=.
 */

type Search = Record<string, string | string[] | undefined>
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

type Props = {
  client: { id: string; name: string }
  member: { role: AppRole }
  base: string
  search: Search
  chrome: ReactNode
}

const periodFrom = (search: Search, today: string) =>
  periodOf({ view: one(search.view), week: one(search.week), month: one(search.month) }, today)

export async function LinkReport(props: Props) {
  const today = agencyToday()
  const period = periodFrom(props.search, today)
  const [links, imports, website] = await Promise.all([
    getReportLinks(props.client.id, period.from, period.to),
    getLinkImports(props.client.id),
    getClientWebsite(props.client.id),
  ])
  return <LinkReportContent {...props} links={links} imports={imports} website={website} today={today} />
}

export function LinkReportContent({
  client,
  member,
  base,
  search,
  chrome,
  links,
  imports,
  website,
  today,
}: Props & { links: ReportLink[]; imports: LinkImport[]; website: string | null; today: string }) {
  const host = hostOf(website)
  return (
    <ReportView
      client={client}
      base={base}
      href={reportHref(base)}
      period={periodFrom(search, today)}
      today={today}
      links={links}
      capped={links.length >= REPORT_MAX}
      imports={imports}
      site={host ?? client.name}
      ownHost={host}
      canWork={can(member.role, "backlinks.weekly")}
      canUndo={can(member.role, "backlinks.undo_import")}
      weeklyReport={canAccess(findClientSection("report")!, member.role)}
      chrome={chrome}
    />
  )
}
