import {
  HEALTH_META,
  STAGE_LABELS,
  type ClientHealth,
  type ClientStage,
} from "@/features/clients/constants"
import { PLATFORM_META, type SocialPlatform } from "@/features/connections/constants"
import { DELIVERABLES, DELIVERABLE_META, type DeliverableKind } from "@/features/overview/constants"
import { STEPS } from "@/features/onboarding/constants"
import { STATUS_META, type TaskStatus } from "@/features/tasks/constants"
import { formatDay } from "@/lib/dates"
import { ROLE_LABELS, type AppRole } from "@/lib/roles"
import type { ActivityEntry } from "./queries"

const str = (v: unknown) => (typeof v === "string" ? v : "")
const role = (v: unknown) => ROLE_LABELS[v as AppRole] ?? str(v)

/** Who did it: client answers come through the portal, so they have no team actor. */
export function actorLabel(
  entry: { action: string; actorName: string | null; clientName?: string | null; meta?: Record<string, unknown> },
  fallback = "System",
) {
  if (entry.actorName) return entry.actorName
  // Reviews and review-page answers come from the client's customers.
  if (entry.action === "review.received") return str(entry.meta?.reviewer) || "A customer"
  if (entry.action === "review_request.rated" || entry.action === "review_request.feedback") {
    return str(entry.meta?.name) || "A customer"
  }
  return entry.action === "request.answered" ? (entry.clientName ?? "The client") : fallback
}

/** One plain sentence per activity_log row, without the actor ("invited Ana R. as a VA"). */
type ActivityLike = Pick<ActivityEntry, "action" | "meta" | "clientName">

const platform = (v: unknown) =>
  PLATFORM_META[v as SocialPlatform]?.label ?? (str(v) || "an account")
const statusLabel = (v: unknown) => STATUS_META[v as TaskStatus]?.label ?? str(v)
const num = (v: unknown) => (typeof v === "number" || typeof v === "string" ? String(v) : "")

const listOf = (items: string[]) =>
  items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`

/** "Toronto,Ontario,Canada" → "Toronto, Canada"; a country stays as it is. */
const place = (v: unknown) => {
  const parts = str(v)
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)
  return parts.length > 1 ? `${parts[0]}, ${parts.at(-1)}` : parts[0] || "a location"
}

const MARKET_FIELD_WORDS: Record<string, string> = {
  place: "the place",
  engines: "the search engines",
  language: "the language",
}

const TARGET_LABELS: Record<string, string> = {
  keywords: "keywords",
  weekly_links: "weekly links a week",
  ...Object.fromEntries(DELIVERABLES.map((k) => [k, DELIVERABLE_META[k].many])),
}

const SEO_FIELD_WORDS: Record<string, string> = {
  title: "the SEO title",
  description: "the meta description",
  focus_keyword: "the focus keyword",
  canonical: "the canonical URL",
  noindex: "noindex",
}

const deliverable = (kind: unknown, n: number) => {
  const meta = DELIVERABLE_META[kind as DeliverableKind]
  if (!meta) return "items"
  return n === 1 ? meta.one : meta.many
}

export function describeActivity(entry: ActivityLike): string {
  const m = entry.meta
  switch (entry.action) {
    case "client.created":
      return `added the client ${str(m.name) || entry.clientName || ""}`.trim()
    case "client.delete_requested":
      return m.now === true
        ? "started deleting the client now"
        : "marked the client for deletion in 7 days (admins can restore it until then)"
    case "client.restored":
      return "restored the client: it won't be deleted"
    case "client.deleted":
      return `deleted the client ${str(m.name)}`.trim()
    case "team.invited":
      return `invited ${str(m.name) || str(m.email)} as ${role(m.role)}`
    case "team.invite_resent":
      return `emailed ${str(m.name) || str(m.email)} their invite again`
    case "team.joined":
      return "joined the team"
    case "team.role_changed":
      return `changed ${str(m.email)} to ${role(m.role)}`
    case "team.disabled":
      return `turned off access for ${str(m.email)}`
    case "team.enabled":
      return `turned access back on for ${str(m.email)}`
    case "team.removed":
      return `removed ${str(m.email)} from the team`
    case "task.created":
      return `created T-${num(m.number)} “${str(m.title)}”`
    case "task.repeated":
      return `finished a repeating task, so T-${num(m.number)} was created for next time`
    case "task.status_changed":
      return `moved T-${num(m.number)} to ${statusLabel(m.to)}`
    case "task.assigned":
      return `assigned T-${num(m.number)} to ${str(m.assignee_name) || "nobody"}`
    case "task.due_changed":
      return str(m.to)
        ? `set T-${num(m.number)} due ${formatDay(str(m.to))}`
        : `removed the due date of T-${num(m.number)}`
    case "task.client_done":
      return `ticked off ${entry.clientName ?? "a client"} on T-${num(m.number)}`
    case "task.client_undone":
      return `un-ticked ${entry.clientName ?? "a client"} on T-${num(m.number)}`
    case "task.commented":
      return `commented on T-${num(m.number)}`
    case "task.deleted":
      return `deleted T-${num(m.number)} “${str(m.title)}”`
    case "onboarding.link_created":
      return "created the onboarding link"
    case "onboarding.link_revoked":
      return "turned off the onboarding link"
    case "onboarding.opened":
      return "opened the onboarding link"
    case "onboarding.step_done":
      return `finished the “${STEPS.find((s) => s.key === str(m.step))?.label ?? str(m.step)}” step`
    case "onboarding.submitted":
      return "sent their onboarding to LeadMaker"
    case "onboarding.applied": {
      const n = Array.isArray(m.fields) ? m.fields.length : 0
      return `applied ${n} onboarding ${n === 1 ? "field" : "fields"} to the profile`
    }
    case "onboarding.reviewed":
      return m.activated
        ? "marked onboarding reviewed and moved the client to Active"
        : "marked onboarding reviewed"
    case "onboarding.reopened":
      return "reopened onboarding so the client can edit again"
    case "vault.viewed":
      return `revealed the ${str(m.site) || "stored"} login`
    case "vault.added":
      return `added a ${str(m.site) || "new"} login`
    case "vault.removed":
      return `removed the ${str(m.site) || "stored"} login`
    case "connection.connected":
      return `connected ${platform(m.platform)}${str(m.name) ? ` “${str(m.name)}”` : ""}`
    case "connection.needs_reconnect":
      return `noticed ${platform(m.platform)}${str(m.name) ? ` “${str(m.name)}”` : ""} needs reconnecting${str(m.reason) ? ` (${str(m.reason)})` : ""}`
    case "connection.restored":
      return `reconnected ${platform(m.platform)}${str(m.name) ? ` “${str(m.name)}”` : ""}`
    case "connection.removed":
      return `disconnected ${platform(m.platform)}${str(m.name) ? ` “${str(m.name)}”` : ""}`
    case "connection.failed":
      return `tried to connect ${platform(m.platform)}, but it didn't finish${str(m.error) ? ` (${str(m.error)})` : ""}`
    case "review.received":
      return `left a ${num(m.rating) ? `${num(m.rating)}-star ` : ""}${platform(m.platform)} review`
    case "review.replied":
      return `replied to ${str(m.reviewer) ? `${str(m.reviewer)}'s ` : "a "}${num(m.rating) ? `${num(m.rating)}-star ` : ""}${platform(m.platform)} review`
    case "review.reply_deleted":
      return `removed the reply to ${str(m.reviewer) ? `${str(m.reviewer)}'s` : "a"} ${platform(m.platform)} review`
    case "review_requests.created": {
      const n = Number(m.count) || 1
      const how = Array.isArray(m.channels) && m.channels.length
        ? ` by ${listOf((m.channels as unknown[]).map((c) => (c === "sms" ? "text" : str(c))))}`
        : " (a link to share)"
      const auto = str(m.source) === "intake" ? " automatically from the booking tool" : ""
      return n === 1 && str(m.name) ? `asked ${str(m.name)} for a review${how}${auto}` : `asked ${n} customers for a review${how}${auto}`
    }
    case "review_request.rated":
      return `rated their experience ${num(m.rating)} out of 5`
    case "review_request.feedback":
      return `left private feedback${num(m.rating) ? ` (${num(m.rating)} stars)` : ""}`
    case "review_request.feedback_handled":
      return `handled ${str(m.name) ? `${str(m.name)}'s` : "a customer's"} private feedback`
    case "reviews.settings_updated":
      return "changed the review settings"
    case "reviews.intake_changed":
      return m.on ? "turned on the automatic review-request link" : "turned off the automatic review-request link"
    case "request.created":
      return `asked ${entry.clientName ?? "the client"} for “${str(m.title)}” (R-${num(m.number)})`
    case "request.answered":
      return `answered R-${num(m.number)} “${str(m.title)}”`
    case "request.done":
      return `marked R-${num(m.number)} “${str(m.title)}” done`
    case "request.reopened":
      return `asked ${entry.clientName ?? "the client"} again for R-${num(m.number)} “${str(m.title)}”`
    case "request.cancelled":
      return `cancelled R-${num(m.number)} “${str(m.title)}”`
    case "request.updated":
      return `updated R-${num(m.number)} “${str(m.title)}”`
    case "client.updated": {
      const fields = Array.isArray(m.fields) ? (m.fields as unknown[]).map(str).filter(Boolean) : []
      if (str(m.stage))
        return `moved the client to ${STAGE_LABELS[m.stage as ClientStage] ?? str(m.stage)}`
      return fields.length ? `updated the client's ${listOf(fields)}` : "updated the client"
    }
    case "client.targets_changed": {
      const changes = (m.changes ?? {}) as Record<string, unknown>
      const parts = Object.entries(changes).map(([k, v]) => {
        const [from, to] = Array.isArray(v) ? v : []
        return `${TARGET_LABELS[k] ?? k} ${num(from)} → ${num(to)}`
      })
      return parts.length
        ? `changed the monthly plan: ${parts.join(", ")}`
        : "changed the monthly plan"
    }
    case "client.health_changed":
      return `changed the status to ${HEALTH_META[m.to as ClientHealth]?.label ?? str(m.to)}${
        str(m.reason) ? ` (${str(m.reason)})` : ""
      }`
    case "work.logged": {
      const q = Number(m.quantity)
      const what = deliverable(m.kind, Math.abs(q))
      return q < 0
        ? `corrected ${what} by −${Math.abs(q)}: “${str(m.title)}”`
        : `logged ${q} ${what}: “${str(m.title)}”`
    }
    case "work.removed":
      return `removed the logged work “${str(m.title)}”`
    case "keyword.added": {
      const n = Number(m.count) || 0
      const phrases = Array.isArray(m.phrases) ? (m.phrases as unknown[]).map(String) : []
      return n === 1 && phrases[0]
        ? `started tracking the keyword “${phrases[0]}”`
        : `started tracking ${n} keywords${
            phrases.length
              ? `: ${phrases
                  .slice(0, 3)
                  .map((p) => `“${p}”`)
                  .join(", ")}${n > 3 ? "…" : ""}`
              : ""
          }`
    }
    case "keyword.removed":
      return `stopped tracking the keyword “${str(m.phrase)}”${str(m.reason) ? ` (${str(m.reason)})` : ""}`
    case "keyword.replaced":
      return `replaced the keyword “${str(m.from)}” with “${str(m.to)}”`
    case "keyword.target_set":
      return `set the target page of “${str(m.phrase)}” to ${str(m.to)}`
    case "keyword.target_cleared":
      return `cleared the target page of “${str(m.phrase)}”`
    case "keyword.research_finished":
      return `ran keyword research${str(m.place) ? ` for ${place(m.place)}` : ""}: ${num(m.saved) || 0} keywords scored${Number(m.new) ? `, ${num(m.new)} new` : ""}`
    case "rank.check_requested":
      return "started a ranking check"
    case "rankings.settings_changed":
      return "changed the ranking settings"
    case "rankings.market_added": {
      const n = Number(m.keywords) || 0
      return `started checking rankings from ${place(m.place)}${n ? ` for ${n} keyword${n === 1 ? "" : "s"}` : ""}`
    }
    case "rankings.market_changed": {
      const fields = Array.isArray(m.fields)
        ? (m.fields as unknown[]).map((f) => MARKET_FIELD_WORDS[String(f)]).filter(Boolean)
        : []
      return `changed ${fields.length ? listOf(fields) : "the settings"} for rankings from ${place(m.place)}`
    }
    case "rankings.market_removed":
      return `stopped checking rankings from ${place(m.place)}`
    case "rankings.home_changed":
      return `made ${place(m.place)} the main ranking location`
    case "rankings.keyword_markets_changed": {
      const n = Number(m.keywords) || 0
      const places = Array.isArray(m.places) ? (m.places as unknown[]).map(place) : []
      const kw = `${n} keyword${n === 1 ? "" : "s"}`
      const where = places.length ? listOf(places) : "other locations"
      return m.mode === "remove"
        ? `stopped checking ${kw} in ${where}`
        : m.mode === "set"
          ? `set where ${kw} ${n === 1 ? "is" : "are"} checked: ${where}`
          : `started checking ${kw} in ${where}`
    }
    case "rank.check_finished": {
      const into = Number(m.moved_into_top10) || 0
      const out = Number(m.moved_out_of_top10) || 0
      const what =
        m.scope === "partial" ? "checked the new keywords" : "finished the weekly ranking check"
      // More than one location: the moves per place ("Canada: 2 into the top 10, 1 out").
      if (Array.isArray(m.markets) && m.markets.length > 1) {
        const places = (m.markets as Record<string, unknown>[])
          .map((x) => {
            const i = Number(x.moved_into_top10) || 0
            const o = Number(x.moved_out_of_top10) || 0
            const moves = [i ? `${i} into the Google top 10` : "", o ? `${o} out` : ""].filter(
              Boolean,
            )
            return moves.length ? `${place(x.name)}: ${moves.join(", ")}` : ""
          })
          .filter(Boolean)
        return places.length
          ? `${what} in ${m.markets.length} locations. ${places.join("; ")}`
          : `${what} in ${m.markets.length} locations`
      }
      const parts = [
        into ? `${into} keyword${into === 1 ? "" : "s"} moved into the Google top 10` : "",
        out ? `${out} dropped out` : "",
      ].filter(Boolean)
      return parts.length ? `${what}: ${parts.join(", ")}` : what
    }
    // Reserved for the AI visibility, Backlinks, Content, Reviews and Report pages.
    case "ai.check_finished":
      return `finished an AI visibility check${num(m.answers) ? `: named in ${num(m.mentions)} of ${num(m.answers)} answers` : num(m.mentions) ? `: named in ${num(m.mentions)} answers` : ""}`
    case "ai.project_saved":
      return m.seeded ? "set up AI visibility from the client's details" : "updated the AI visibility setup"
    case "ai.brand_saved":
      return `updated the tracked brand ${str(m.brand) || ""}`.trim()
    case "ai.prompts_added":
      return `added ${num(m.count) || 1} AI visibility ${Number(m.count) === 1 ? "question" : "questions"}`
    case "ai.run_started":
      return "started an AI visibility check"
    case "ai.action_done":
      return `marked an AI visibility fix done: ${str(m.title)}`
    case "ai.action_in_progress":
      return `started the AI visibility action: ${str(m.title)}`
    case "ai.action_declined":
      return `declined the AI visibility action: ${str(m.title)}`
    case "ai.action_new":
      return `reopened the AI visibility action: ${str(m.title)}`
    case "ai.sent_to_backlinks":
      return `sent ${str(m.site) || "a site"} from AI visibility to Backlinks`
    case "backlink.target_added":
      return `added ${str(m.place) || "a place"} to the places for backlinks`
    case "backlink.brief_saved":
      return `saved the backlink strategy brief (version ${num(m.version) || 1})`
    case "backlink.ai_search_started":
      if (str(m.kind) === "competitors")
        return `started competitor backlinks for ${num(m.competitors) || 2} competitors`
      return `started a Shockwave AI Search for ${num(m.places) || 1} ${Number(m.places) === 1 ? "place" : "places"}${str(m.looks_for) === "weekly" ? " (Weekly)" : str(m.looks_for) === "both" ? " (One-time and Weekly)" : ""}`
    case "backlink.ai_search_finished":
      if (str(m.kind) === "competitors")
        return `finished competitor backlinks: ${num(m.gap_sites) || 0} linking sites, ${num(m.review) || 0} in the top 30`
      if (str(m.looks_for) === "weekly") return `finished a Shockwave AI Search: ${num(m.weekly) || 0} Weekly sites to review`
      if (str(m.looks_for) === "both")
        return `finished a Shockwave AI Search: ${num(m.review) || 0} One-time and ${num(m.weekly) || 0} Weekly to review`
      return `finished a Shockwave AI Search: ${num(m.review) || 0} in the top 30`
    case "backlink.competitors_saved":
      return `updated the client's competitors${num(m.count) ? ` (${num(m.count)})` : ""}`
    case "backlink.ai_reviewed":
      return `${str(m.decision) === "approve" ? "approved" : str(m.decision) === "reject" ? "rejected" : "restored"} ${num(m.count) || 1} AI-found ${Number(m.count) === 1 ? "place" : "places"}`
    case "backlink.reranked":
      return `re-ranked the backlink places: ${num(m.review) || 0} One-time and ${num(m.weekly) || 0} Weekly to review`
    case "backlink.target_removed":
      return `removed ${str(m.place) || "a place"} from the places for backlinks`
    case "backlink.discovery_finished": {
      const n = Number(m.new) || 0
      return `searched Google for backlink places: ${n} new place${n === 1 ? "" : "s"}${Number(m.known) ? `, ${num(m.known)} already known` : ""}`
    }
    case "backlink.reviewed": {
      const n = Number(m.count) || 0
      const sites = Array.isArray(m.sites) ? (m.sites as unknown[]).map(String) : []
      const verb =
        m.decision === "approve"
          ? "approved"
          : m.decision === "reject"
            ? "rejected"
            : "moved back to review"
      const what =
        n === 1 && sites[0]
          ? sites[0]
          : `${n} backlink places${sites.length ? ` (${sites.slice(0, 3).join(", ")}${n > 3 ? "…" : ""})` : ""}`
      return `${verb} ${what}`
    }
    case "backlink.strength_checked":
      return `checked the site strength of ${num(m.count) || 0} backlink places`
    case "backlink.directory_blocked":
      return `blocked ${str(m.site) || "a site"} for every client${str(m.reason) ? ` (${str(m.reason)})` : ""}`
    case "backlink.directory_unblocked":
      return `unblocked ${str(m.site) || "a site"}`
    case "backlink.live":
      return `confirmed a backlink live on ${str(m.site) || "a directory"}`
    case "backlink.manual_picked": {
      const n = Number(m.count) || 0
      const sites = Array.isArray(m.sites) ? (m.sites as unknown[]).map(String) : []
      return `added ${n === 1 && sites[0] ? sites[0] : `${n} catalog sites`} to the backlink work list${n > 1 && sites.length ? ` (${sites.slice(0, 3).join(", ")}${n > 3 ? "…" : ""})` : ""}`
    }
    case "backlink.manual_added":
      return `added ${str(m.site) || "a site"} by hand to the backlink work list`
    case "backlink.went_live":
      return `marked the ${str(m.site) || "backlink"} listing live`
    case "backlink.submission_status":
      return `moved the ${str(m.site) || "backlink"} listing to ${str(m.to).replace(/_/g, " ") || "a new status"}`
    case "backlink.submissions_bulk":
      return `updated ${num(m.count) || 0} backlink listings`
    case "backlink.weekly_reviewed": {
      const n = Number(m.count) || 0
      const verbs: Record<string, string> = {
        approve: "approved",
        reject: "rejected",
        restore: "restored",
        promote: "moved up",
        pause: "paused",
        resume: "resumed",
      }
      return `${verbs[str(m.decision)] ?? "updated"} ${n} weekly backlink site${n === 1 ? "" : "s"}`
    }
    case "backlink.weekly_site_added":
      return `added ${str(m.site) || "a site"} to the weekly backlink sites`
    case "backlink.moved":
      return `moved ${str(m.site) || "a site"} to the ${m.to === "weekly" ? "weekly" : "one-time"} backlinks`
    case "backlink.weekly_live":
      return `saved a live weekly link on ${str(m.site) || "a site"}`
    case "backlink.week_planned": {
      const n = Number(m.posts) || 0
      return `planned ${n} weekly backlink post${n === 1 ? "" : "s"}`
    }
    case "backlink.weekly_deleted":
      return `deleted a weekly backlink post for ${str(m.site) || "a site"}`
    case "backlink.links_added": {
      const n = Number(m.count) || 0
      return `added ${n} live link${n === 1 ? "" : "s"}${m.made_by === "vendor" ? " made by the outside company" : ""}${str(m.file) ? ` from ${str(m.file)}` : ""}`
    }
    case "backlink.import_undone":
      return `undid an import of ${num(m.count) || 0} links`
    case "backlink.link_checked":
      return m.gone ? "marked a backlink as gone" : "confirmed a backlink is still there"
    case "catalog.site_saved":
      return `saved ${str(m.site) || "a site"} in the backlink catalog`
    case "catalog.suggestion_reviewed":
      return `${m.accepted ? "accepted" : "declined"} ${str(m.site) || "a site"} for the backlink catalog`
    case "article.published":
      return `published the article “${str(m.title)}”`
    case "rank.scan_requested":
      return "started a ranking scan"
    case "rank.scan_finished":
      return `finished a ranking scan${str(m.place) ? ` in ${place(m.place)}` : ""}: ${num(m.total)} keywords, ${num(m.keep)} to keep, ${num(m.quick_win)} quick wins`
    case "rank.scan_failed":
      return `ran a ranking scan that didn't finish${str(m.error) ? `: ${str(m.error)}` : ""}`
    case "rank.scan_settings_saved":
      return "changed the ranking scan settings"
    case "content.post_scheduled":
      return `scheduled the post “${str(m.title)}”`
    case "content.post_published":
      return `published the post “${str(m.title)}”`
    case "content.post_partial":
      return `published the post “${str(m.title)}” to some accounts; others failed`
    case "content.post_failed":
      return `couldn't publish the post “${str(m.title)}”${str(m.error) ? `: ${str(m.error)}` : ""}`
    case "content.post_cancelled":
      return `cancelled the post “${str(m.title)}”`
    case "content.post_deleted":
      return `deleted the post “${str(m.title)}”`
    case "content.article_scheduled":
      return `scheduled the article “${str(m.title)}” on ${str(m.site) || "WordPress"}`
    case "content.article_published":
      return `published the article “${str(m.title)}” on ${str(m.site) || "WordPress"}`
    case "connection.site_connected":
      return `connected the Git site ${str(m.repo)}${str(m.via) === "onboarding" ? " from the onboarding link" : ""}`
    case "connection.site_removed":
      return `disconnected the Git site ${str(m.repo)}`
    case "connection.site_problem":
      return `found a problem with the Git site ${str(m.repo)}${str(m.error) ? `: ${str(m.error)}` : ""}`
    case "connection.wp_connected":
      return str(m.via) === "check"
        ? `reconnected the WordPress site ${str(m.site)} (it answers again)`
        : `connected the WordPress site ${str(m.site)} with the LeadMaker Connector${str(m.via) === "onboarding" ? " from the onboarding link" : ""}`
    case "connection.wp_removed":
      return str(m.reason) === "reconnected"
        ? `replaced the connection to ${str(m.site)} (the site was connected again)`
        : str(m.reason)
          ? `disconnected the WordPress site ${str(m.site)} (${str(m.reason)})`
          : `disconnected the WordPress site ${str(m.site)}`
    case "connection.wp_problem":
      return `found a problem with the WordPress site ${str(m.site)}${str(m.error) ? `: ${str(m.error)}` : ""}`
    case "website.seo_updated":
    case "website.seo_reverted": {
      const fields = Array.isArray(m.fields)
        ? m.fields.map((f) => SEO_FIELD_WORDS[str(f)] ?? "").filter(Boolean)
        : []
      const what = listOf(fields) || "the SEO"
      const page = str(m.page) ? `“${str(m.page)}”` : "a page"
      return entry.action === "website.seo_reverted"
        ? `undid a change to ${what} of ${page} on ${str(m.site) || "WordPress"}`
        : `changed ${what} of ${page} on ${str(m.site) || "WordPress"}`
    }
    case "website.redirect_added":
    case "website.redirect_removed": {
      const from = str(m.from) || "an old address"
      const site = str(m.site) || "WordPress"
      const undo = m.undo === true ? " (undo)" : ""
      if (entry.action === "website.redirect_removed")
        return `removed the redirect from ${from} on ${site}${undo}`
      return num(m.code) === "410"
        ? `marked ${from} as gone on ${site}${undo}`
        : `redirected ${from} to ${str(m.to) || "a new address"} on ${site}${undo}`
    }
    case "website.schema_set":
      return `sent the business details (LocalBusiness schema) to ${str(m.site) || "WordPress"}`
    case "website.schema_removed":
      return `removed the business details (LocalBusiness schema) from ${str(m.site) || "WordPress"}`
    case "content.article_failed":
      return `couldn't publish the article “${str(m.title)}”${str(m.error) ? `: ${str(m.error)}` : ""}`
    case "content.article_removed":
      return `found that the article “${str(m.title)}” was ${str(m.how) === "unpublished" ? "unpublished" : "deleted"} on ${str(m.site) || "WordPress"}`
    case "content.article_restored":
      return `found the article “${str(m.title)}” back on ${str(m.site) || "WordPress"}`
    case "content.article_expired":
      return `deleted the article “${str(m.title)}”, 30 days after it was removed from the site`
    case "content.article_deleted":
      return `deleted the article draft “${str(m.title)}”`
    case "review.received":
      return `received a ${num(m.rating)}-star review${str(m.author) ? ` from ${str(m.author)}` : ""}`
    case "report.created":
      return `made the ${str(m.month) || "monthly"} report draft`
    case "report.approved":
      return `approved the ${str(m.month) || "monthly"} report`
    case "report.reopened":
      return `reopened the ${str(m.month) || "monthly"} report for changes`
    case "report.sent":
      return `emailed the ${str(m.month) || "monthly"} report to the client`
    case "weekly_report.created":
      return `made the weekly report for the week of ${str(m.week)}`
    case "weekly_report.approved":
      return `approved the weekly report for the week of ${str(m.week)}`
    case "weekly_report.reopened":
      return `reopened the weekly report for the week of ${str(m.week)}`
    case "weekly_report.sent":
      return `emailed the weekly report for the week of ${str(m.week)}`
    case "weekly_report.switched":
      return m.on === true ? "turned on weekly report emails to the client" : "turned off weekly report emails to the client"
    default:
      return entry.action.replace(/[._]/g, " ")
  }
}
