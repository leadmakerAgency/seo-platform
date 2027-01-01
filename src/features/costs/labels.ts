/** Plain names for cost areas, features and Zernio products. */

export const AREA_LABELS: Record<string, string> = {
  rankings: "Rankings",
  ai_visibility: "AI visibility",
  backlinks: "Backlinks",
  content: "Content",
  reviews: "Reviews",
  reports: "Monthly report",
  website: "Website (on-page)",
  other: "Other",
}

/** The client page each area links to (segment under /clients/[slug]/). */
export const AREA_SEGMENT: Record<string, string> = {
  rankings: "rankings",
  ai_visibility: "ai-visibility",
  backlinks: "backlinks",
  content: "content",
  reviews: "reviews",
  reports: "report",
  website: "on-page-seo",
}

const FEATURE_LABELS: Record<string, string> = {
  "rankings.check": "Ranking check",
  "rankings.scan": "Ranking scan",
  "rankings.research": "Keyword research",
  "ai_visibility.run": "AI visibility check",
  "backlinks.discovery": "Find places (backlinks)",
  "backlinks.ai_search": "AI search (backlinks)",
  "backlinks.strength": "Site strength check",
  "backlinks.catalog": "Catalog site check",
  "backlinks.shortlist": "Backlink shortlist",
  "backlinks.place_check": "Site relevance check",
  "backlinks.pitch": "Outreach email draft",
  "backlinks.post_text": "Weekly post text",
  "setup.background": "Background check",
  "reports.narrative": "Report summary",
  "content.repurpose": "Posts from an article",
  "content.post_variants": "Post versions",
  "content.article_draft": "Article draft",
  "content.article_outline": "Article outline",
  "content.seo_fields": "SEO title and description",
  other: "Other",
}

/** "rankings.check" → "Ranking check"; unknown features keep a readable form. */
export function featureLabel(feature: string | null): string {
  if (!feature) return "Other"
  if (FEATURE_LABELS[feature]) return FEATURE_LABELS[feature]
  const [area, rest] = feature.split(".", 2)
  const base = AREA_LABELS[area === "ai_search" ? "backlinks" : area] ?? area
  return rest ? `${base}: ${rest.replace(/_/g, " ")}` : base
}

const PRODUCT_LABELS: Record<string, string> = {
  accounts: "Connected accounts",
  xApi: "X (Twitter) posts and reads",
  messages: "Inbox messages",
  automations: "Automations",
  ads: "Ads",
  websiteEvents: "Website tracking",
  all: "Zernio",
  other: "Other",
}

export const productLabel = (product: string) => PRODUCT_LABELS[product] ?? product

const PLATFORM_LABELS: Record<string, string> = {
  googlebusiness: "Google Business",
  googlesearchconsole: "Search Console",
  facebook: "Facebook",
  instagram: "Instagram",
  linkedin: "LinkedIn",
  youtube: "YouTube",
  twitter: "X (Twitter)",
  tiktok: "TikTok",
  pinterest: "Pinterest",
  threads: "Threads",
  wordpress: "WordPress",
}

export const platformLabel = (p: string) => PLATFORM_LABELS[p] ?? p

export const formatUsd = (v: number, digits = 2) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(v)

/** Small amounts keep cents; under a cent shows "<$0.01" instead of "$0.00". */
export function money(v: number): string {
  if (v === 0) return "$0"
  if (Math.abs(v) < 0.01) return "<$0.01"
  return formatUsd(v, Math.abs(v) >= 1000 ? 0 : 2)
}
