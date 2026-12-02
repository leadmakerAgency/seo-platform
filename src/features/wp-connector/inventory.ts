/**
 * Cleaning what the plugin sends before it's stored (pure; the site is untrusted input).
 * content.list items → wp_pages rows, and site.info → the snapshot kept in detected.site.
 */

const STATUSES = new Set(["publish", "draft", "future", "private", "pending", "trash"])

const str = (v: unknown, max: number): string | null =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null
const bool = (v: unknown) => v === true
const int = (v: unknown, min = 0): number | null =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= Number.MAX_SAFE_INTEGER
    ? v
    : null
const url = (v: unknown, max = 1000): string | null =>
  typeof v === "string" && /^https?:\/\/[^\s]+$/i.test(v) && v.length <= max ? v : null
const iso = (v: unknown): string | null =>
  typeof v === "string" &&
  /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:?\d\d)$/.test(v) &&
  Number.isFinite(Date.parse(v))
    ? v
    : null
const slugish = (v: unknown, max = 40): string | null =>
  typeof v === "string" && new RegExp(`^[a-z0-9_-]{1,${max}}$`).test(v) ? v : null

export type PageRow = {
  id: number
  type: string
  status: string
  title: string
  slug: string | null
  url: string | null
  parent: number | null
  menu_order: number | null
  author_name: string | null
  template: string | null
  modified_gmt: string | null
  published_gmt: string | null
  word_count: number | null
  builder: string | null
  featured_image_url: string | null
  seo: {
    title: string | null
    description: string | null
    template: boolean
    focus_keyword: string | null
    canonical: string | null
    noindex: boolean
    nofollow: boolean
  }
  is_front_page: boolean
  is_posts_page: boolean
  in_menu: boolean
  password_protected: boolean
}

/** One content.list item → a row for store_wp_pages, or null when it isn't usable. */
export function cleanItem(item: unknown): PageRow | null {
  if (!item || typeof item !== "object") return null
  const i = item as Record<string, unknown>
  const id = int(i.id, 1)
  const type = slugish(i.type)
  const status = typeof i.status === "string" && STATUSES.has(i.status) ? i.status : null
  if (!id || !type || !status) return null
  const s = (i.seo && typeof i.seo === "object" ? i.seo : {}) as Record<string, unknown>
  return {
    id,
    type,
    status,
    title: str(i.title, 500) ?? "",
    slug: str(i.slug, 200),
    url: url(i.url),
    parent: int(i.parent),
    menu_order:
      typeof i.menu_order === "number" && Number.isInteger(i.menu_order)
        ? Math.max(-1e9, Math.min(1e9, i.menu_order))
        : null,
    author_name: str(i.author_name, 200),
    template: str(i.template, 200),
    modified_gmt: iso(i.modified_gmt),
    published_gmt: iso(i.published_gmt),
    word_count: int(i.word_count),
    builder: slugish(i.builder),
    featured_image_url: url(i.featured_image_url),
    seo: {
      title: str(s.title, 600),
      description: str(s.description, 1000),
      template: bool(s.template),
      focus_keyword: str(s.focus_keyword, 200),
      canonical: str(s.canonical, 1000),
      noindex: bool(s.noindex),
      nofollow: bool(s.nofollow),
    },
    is_front_page: bool(i.is_front_page),
    is_posts_page: bool(i.is_posts_page),
    in_menu: bool(i.in_menu),
    password_protected: bool(i.password_protected),
  }
}

export type SiteSnapshot = {
  name: string | null
  language: string | null
  timezone: string | null
  https: boolean
  permalinks_pretty: boolean
  blog_public: boolean
  theme: { name: string | null; version: string | null; parent: string | null }
  seo_plugin: {
    slug: string
    name: string | null
    version: string | null
    supports_focus: boolean
    /** The fields LeadMaker can change; missing on plugin builds before SEO edits. */
    supports?: string[]
  }
  page_builder: string | null
  cache_plugins: string[]
  security_plugins: string[]
  plugins: { slug: string; name: string; version: string; active: boolean }[]
  counts: Record<string, number>
  sitemap: string | null
  scopes: string[]
  read_at: string
}

/** site.info → what we keep (names and versions only). */
export function siteSnapshot(info: unknown, now = new Date()): SiteSnapshot | null {
  if (!info || typeof info !== "object") return null
  const i = info as Record<string, unknown>
  const obj = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {})
  const list = (v: unknown, max: number) =>
    Array.isArray(v)
      ? v
          .map((x) => slugish(x, 80))
          .filter((x): x is string => Boolean(x))
          .slice(0, max)
      : []
  const theme = obj(i.theme)
  const seo = obj(i.seo_plugin)
  const sitemaps = obj(i.sitemaps)
  const counts: Record<string, number> = {}
  for (const [k, v] of Object.entries(obj(i.counts)).slice(0, 30)) {
    const key = slugish(k)
    const n = int(v)
    if (key && n !== null) counts[key] = n
  }
  const plugins = Array.isArray(i.plugins)
    ? i.plugins
        .map((p) => obj(p))
        .map((p) => ({
          slug: slugish(p.slug, 80),
          name: str(p.name, 120),
          version: str(p.version, 40) ?? "",
          active: bool(p.active),
        }))
        .filter((p): p is { slug: string; name: string; version: string; active: boolean } =>
          Boolean(p.slug && p.name),
        )
        .slice(0, 200)
    : []
  return {
    name: str(i.name, 200),
    language: str(i.language, 20),
    timezone: str(i.timezone, 60),
    https: bool(i.https),
    permalinks_pretty: i.permalinks_pretty !== false,
    // Missing means we couldn't tell: only an explicit false is "discouraged".
    blog_public: i.blog_public !== false,
    theme: {
      name: str(theme.name, 120),
      version: str(theme.version, 40),
      parent: str(theme.parent, 120),
    },
    seo_plugin: {
      slug: slugish(seo.slug, 20) ?? "none",
      name: str(seo.name, 60),
      version: str(seo.version, 40),
      supports_focus: bool(seo.supports_focus),
      ...(Array.isArray(seo.supports)
        ? {
            supports: seo.supports.filter(
              (f): f is string =>
                typeof f === "string" &&
                ["title", "description", "focus_keyword", "canonical", "noindex"].includes(f),
            ),
          }
        : {}),
    },
    page_builder: slugish(i.page_builder),
    cache_plugins: list(i.cache_plugins, 20),
    security_plugins: list(i.security_plugins, 20),
    plugins,
    counts,
    sitemap: url(sitemaps.seo_plugin) ?? null,
    scopes: scopesFrom(i.scopes),
    read_at: now.toISOString(),
  }
}

/** Scope names ("content.read") from the plugin. */
export function scopesFrom(v: unknown): string[] {
  return Array.isArray(v)
    ? v.filter((s): s is string => typeof s === "string" && /^[a-z]+\.[a-z]+$/.test(s)).slice(0, 10)
    : []
}

/** Why a site needs attention from its snapshot, or null. */
export function siteProblem(site: Pick<SiteSnapshot, "blog_public" | "scopes">): string | null {
  if (!site.blog_public) {
    return "Search engines are blocked on this site: in WordPress, Settings → Reading → “Discourage search engines from indexing this site” is ticked."
  }
  if (!site.scopes.includes("content.read")) {
    return "The client switched off “Read your pages and posts” in the LeadMaker Connector settings, so LeadMaker can't check the site."
  }
  return null
}
