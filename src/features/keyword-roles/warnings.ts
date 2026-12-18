/**
 * Warnings about a keyword's role (docs/plans/keyword-roles/00-plan.md, section 5). Pure, so the
 * Keywords tab can work them out in the browser.
 */
import { ROLE_GROUP, type KeywordRole, type SitePageType } from "@/lib/keyword-role/types"

import type { RoleIssue } from "./constants"

const PAGE_TYPES: SitePageType[] = ["home", "service", "city", "contact", "about", "faq", "pricing"]

export type RoleIssueInput = {
  role: KeywordRole | null
  confidence: "high" | "medium" | "low" | null
  /** Google position of the client, if found. */
  position: number | null
  /** Type of the client's page Google ranks, if known. */
  rankingType: SitePageType | null
  /** The keyword has a target page or article. */
  hasTarget: boolean
  /** Google shows a map pack or mostly business pages (from the evidence). */
  serpWantsPage: boolean
}

export function roleIssues(k: RoleIssueInput): RoleIssue[] {
  if (!k.role) return []
  const group = ROLE_GROUP[k.role]
  const out: RoleIssue[] = []
  const ranks = k.position !== null
  if (ranks && k.rankingType) {
    if (group === "page" && k.rankingType === "article") out.push(k.serpWantsPage ? "promote" : "wrong_page")
    if (group === "article" && PAGE_TYPES.includes(k.rankingType) && k.rankingType !== "faq") out.push("wrong_page")
  }
  if (!ranks && !k.hasTarget && k.confidence !== "low") {
    // The home page always exists; contact and about pages almost always do.
    if (group === "page" && k.role !== "home" && k.role !== "contact") out.push("no_page")
    if (group === "article") out.push("no_article")
  }
  return out
}
