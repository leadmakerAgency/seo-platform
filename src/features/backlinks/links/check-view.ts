import type { Tone } from "@/components/common/status"
import type { Enums } from "@/lib/supabase/database.types"

/** The link checker's answers in plain words (plan 13, Phase 7). Pure. */

export type PageState = Enums<"link_page_state">
export type LinkState = Enums<"link_found_state">

export type CheckedLink = {
  gone: boolean
  pageState: PageState | null
  linkState: LinkState | null
  indexable: boolean | null
  checkedAt: string | null
  checkNote: string | null
  /** A person looked and says the link is there. */
  confirmedAt: string | null
  /** Looks in a row, a day apart, that found no page. */
  checkFails: number
}

export type CheckView = {
  label: string
  tone: Tone
  /** What it means, in one sentence. */
  means: string
  /** A person has to open the link and decide. */
  needsLook: boolean
  /** The page asks Google not to list it. */
  hidden: boolean
}

const LINKS: Partial<Record<LinkState, { label: string; tone: Tone; means: string }>> = {
  followed: { label: "Followed link", tone: "success", means: "There is a clickable link, and nothing tells Google to ignore it." },
  nofollow: { label: "Nofollow link", tone: "info", means: "There is a clickable link. It brings visitors, but Google is told not to count it." },
  ugc: { label: "User post link", tone: "info", means: "There is a clickable link, marked as posted by a user. Google usually doesn't count it." },
  sponsored: { label: "Sponsored link", tone: "info", means: "There is a clickable link, marked as paid. Google doesn't count it." },
}

/** The kinds of link, for the client's weekly report. */
export const LINK_LABELS: Partial<Record<LinkState, string>> = Object.fromEntries(
  Object.entries(LINKS).map(([state, l]) => [state, l.label]),
)

export function checkView(l: CheckedLink): CheckView {
  const view = (label: string, tone: Tone, means: string, needsLook = false): CheckView => ({
    label, tone, means, needsLook, hidden: l.pageState === "open" && l.indexable === false,
  })
  if (l.gone) return view("Gone", "danger", "Someone marked this link as gone. It doesn't count.")
  if (!l.checkedAt || !l.pageState) return view("Not checked yet", "neutral", "New links are checked within about 15 minutes.")
  const found = l.pageState === "open" && l.linkState ? LINKS[l.linkState] : undefined
  if (found) return view(found.label, found.tone, found.means)
  if (l.pageState === "gone") {
    if (l.checkFails >= 2)
      return view("Page gone", "danger", "The page was missing twice, at least a day apart. Open it, then mark it as gone or say it's there.", true)
    if (l.checkFails === 1)
      return view("Page not found", "warning", "The page was missing this time. It is checked once more after a day, then a person decides.")
  }
  if (l.confirmedAt) return view("Checked by hand", "success", "Someone opened the page and saw the link.")
  if (l.pageState === "open" && l.linkState === "text_only")
    return view("Name only, no link", "warning", "The business is mentioned, but people can't click through to the website.", true)
  if (l.pageState === "open" && l.linkState === "not_found")
    return view("No link found", "warning", "The page opens, but no link to the client was seen. Open it and look.", true)
  if (l.pageState === "error") return view("Didn't open", "neutral", "The site had a problem. It is checked again in two days.")
  return view("Check by hand", "neutral", "The checker couldn't read this page. Open it and say if the link is there.", true)
}
