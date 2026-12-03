/**
 * On-page SEO issues for connector sites (docs/plans/wp-connector/04-site-and-inventory.md).
 * Pure: the sync computes them for the whole site after each run (duplicates need every page),
 * and scripts/wp-connector-check.ts checks every rule.
 */

export const LIMITS = {
  titleMax: 60,
  titleMin: 25,
  descriptionMax: 160,
  descriptionMin: 70,
  thinWords: 300,
} as const

export type IssueCode =
  | "missing_title"
  | "missing_description"
  | "title_long"
  | "title_short"
  | "description_long"
  | "description_short"
  | "duplicate_title"
  | "duplicate_description"
  | "noindex_important"
  | "thin_content"
  | "no_focus_keyword"

export type PageForIssues = {
  id: number
  type: string
  status: string
  title: string
  seoTitle: string | null
  seoDescription: string | null
  seoTemplate: boolean
  focusKeyword: string | null
  noindex: boolean
  isFrontPage: boolean
  isPostsPage: boolean
  inMenu: boolean
  wordCount: number | null
  builder: string | null
  passwordProtected: boolean
  deleted: boolean
}

export const ISSUE_INFO: Record<
  IssueCode | "site_discouraged",
  { label: string; severity: "critical" | "warning" | "info" }
> = {
  site_discouraged: {
    label: "Search engines are blocked for the whole site",
    severity: "critical",
  },
  noindex_important: {
    label: "Hidden from Google (noindex) on an important page",
    severity: "critical",
  },
  missing_title: { label: "No title", severity: "warning" },
  missing_description: { label: "No meta description", severity: "warning" },
  duplicate_title: { label: "Same title as another page", severity: "warning" },
  duplicate_description: { label: "Same meta description as another page", severity: "warning" },
  title_long: { label: `Title over ${LIMITS.titleMax} characters`, severity: "info" },
  title_short: { label: `Title under ${LIMITS.titleMin} characters`, severity: "info" },
  description_long: {
    label: `Meta description over ${LIMITS.descriptionMax} characters`,
    severity: "info",
  },
  description_short: {
    label: `Meta description under ${LIMITS.descriptionMin} characters`,
    severity: "info",
  },
  thin_content: { label: `Under ${LIMITS.thinWords} words`, severity: "info" },
  no_focus_keyword: { label: "No focus keyword", severity: "info" },
}

/** Lower-case, single spaces, no surrounding spaces or punctuation runs: for duplicate checks. */
export const normalize = (s: string) =>
  s
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[\s|·•–—-]+$/g, "")
    .trim()

const len = (s: string) => [...s.trim()].length

/**
 * The title Google will most likely see: the SEO title when it's plain text, otherwise the
 * post title (SEO plugins add the site name to it, which we can't render here). Null when the
 * SEO title is a template we can't measure.
 */
export function effectiveTitle(
  p: Pick<PageForIssues, "seoTitle" | "seoTemplate" | "title">,
): string | null {
  if (p.seoTitle && !p.seoTemplate) return p.seoTitle
  if (p.seoTitle && p.seoTemplate) return null
  return p.title.trim() ? p.title : ""
}

/** Pages that count: published, not deleted, not behind a password. */
const counts = (p: PageForIssues) => p.status === "publish" && !p.deleted && !p.passwordProtected

/** Issues per page id. Unpublished or deleted pages get none. */
export function pageIssues(
  pages: PageForIssues[],
  opts: {
    supportsFocus: boolean
    /** False when the site's SEO plugin is one we can't read: no title or description issues. */
    seoReadable?: boolean
  },
): Map<number, IssueCode[]> {
  const readable = opts.seoReadable !== false
  const live = pages.filter(counts)
  const indexed = live.filter((p) => !p.noindex)

  const titleCount = new Map<string, number>()
  const descCount = new Map<string, number>()
  for (const p of indexed) {
    const t = effectiveTitle(p)
    if (t) titleCount.set(normalize(t), (titleCount.get(normalize(t)) ?? 0) + 1)
    if (p.seoDescription && !p.seoTemplate) {
      descCount.set(
        normalize(p.seoDescription),
        (descCount.get(normalize(p.seoDescription)) ?? 0) + 1,
      )
    }
  }

  const out = new Map<number, IssueCode[]>()
  for (const p of pages) {
    const issues: IssueCode[] = []
    if (counts(p)) {
      if (p.noindex) {
        // Hidden pages only matter when they shouldn't be hidden.
        if (p.isFrontPage || p.inMenu) issues.push("noindex_important")
      } else {
        const title = readable ? effectiveTitle(p) : null
        if (title === "") issues.push("missing_title")
        else if (title) {
          if (len(title) > LIMITS.titleMax) issues.push("title_long")
          else if (len(title) < LIMITS.titleMin) issues.push("title_short")
          if ((titleCount.get(normalize(title)) ?? 0) > 1) issues.push("duplicate_title")
        }

        if (!readable) {
          // The SEO plugin keeps titles and descriptions where we can't see them.
        } else if (!p.seoDescription) issues.push("missing_description")
        else if (!p.seoTemplate) {
          if (len(p.seoDescription) > LIMITS.descriptionMax) issues.push("description_long")
          else if (len(p.seoDescription) < LIMITS.descriptionMin) issues.push("description_short")
          if ((descCount.get(normalize(p.seoDescription)) ?? 0) > 1)
            issues.push("duplicate_description")
        }

        const standard = p.type === "page" || p.type === "post"
        if (
          standard &&
          !p.isPostsPage &&
          p.builder === null &&
          p.wordCount !== null &&
          p.wordCount < LIMITS.thinWords
        ) {
          issues.push("thin_content")
        }
        if (opts.supportsFocus && !p.focusKeyword?.trim()) issues.push("no_focus_keyword")
      }
    }
    out.set(p.id, issues)
  }
  return out
}

/** Same members, any order. */
export const sameIssues = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && [...a].sort().join("|") === [...b].sort().join("|")
