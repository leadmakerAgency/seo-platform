import { Parser } from "htmlparser2"

import { countWords } from "./match"
import { emptyPageText, type PageText } from "./zones"

/**
 * HTML → the zones of a page (plan section 2c). Menus, headers, footers, sidebars, forms and
 * scripts are left out; <main> alone is used when it holds the content. Plain text only: nothing
 * here is ever rendered as HTML.
 */

export type PageHead = {
  canonical: string | null
  lang: string | null
  noindex: boolean
  /** Same-site links anywhere on the page, menus included (for finding pages). */
  allLinks: string[]
  /** An empty page that fills itself with JavaScript. */
  jsOnly: boolean
  words: number
  cut: boolean
  /** schema.org types in the page's JSON-LD ("BlogPosting", "LocalBusiness"…), for its page type. */
  schemaTypes: string[]
}

export const MAX_TEXT_CHARS = 60_000
const MAX_LINKS = 300

const NEVER = new Set(["script", "style", "noscript", "svg", "template", "iframe", "select", "button", "canvas", "object", "math", "dialog", "textarea", "pre"])
const CHROME_TAGS = new Set(["nav", "aside", "form"])
const CHROME_ROLES = new Set(["navigation", "banner", "contentinfo", "search", "dialog", "complementary"])
/** Old-style layouts without <main>: whole class or id names only, never parts of them. */
const CHROME_NAMES = new Set(
  "header footer nav navigation menu sidebar site-header site-footer main-navigation main-nav navbar topbar top-bar breadcrumb breadcrumbs cookie-notice cookie-banner elementor-location-header elementor-location-footer widget-area".split(" "),
)
const HEADINGS = new Set(["h1", "h2", "h3", "h4", "h5", "h6"])
const BLOCKS = new Set(
  "p div section article main ul ol li dl dt dd table thead tbody tfoot tr td th blockquote figure figcaption address details summary hr header footer fieldset legend body".split(" "),
)
const VOID = new Set("area base br col embed hr img input link meta source track wbr".split(" "))

type Block = { kind: "h1" | "heading" | "text" | "alt"; text: string; main: boolean }

export function readHtml(html: string, pageUrl: string): { page: PageText; head: PageHead } {
  const blocks: Block[] = []
  const links: { href: string; text: string; main: boolean }[] = []
  const allLinks = new Set<string>()
  let seoTitle = ""
  let meta: string | null = null
  let canonical: string | null = null
  let lang: string | null = null
  let noindex = false
  let scripts = 0
  let ldJson: string | null = null
  const ldBlocks: string[] = []

  /** Depth counters; each open tag remembers what it raised so its close undoes exactly that. */
  type Open = { name: string; never: boolean; chrome: boolean; main: boolean; article: boolean; chromeOutside: number }
  const stack: Open[] = []
  let never = 0
  let chrome = 0
  let main = 0
  let article = 0
  let inTitle = false
  let heading: string | null = null
  let buffer = ""
  let link: { href: string; text: string } | null = null

  const resolve = (href: string | undefined): string | null => {
    if (!href || /^(#|mailto:|tel:|javascript:|data:)/i.test(href.trim())) return null
    try {
      const u = new URL(href.trim(), pageUrl)
      return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : null
    } catch {
      return null
    }
  }
  const tidy = (s: string) => s.replace(/\s+/g, " ").trim()
  const flush = () => {
    const text = tidy(buffer)
    buffer = ""
    if (!text) return
    blocks.push({ kind: heading === "h1" ? "h1" : heading ? "heading" : "text", text, main: main > 0 })
  }
  /** The page's main heading often sits in a <header>, so it is kept there too. */
  const skipped = () => never > 0 || (chrome > 0 && heading !== "h1")

  const parser = new Parser(
    {
      onopentag(name, a) {
        if (name === "html") lang = a.lang?.trim().slice(0, 20) || null
        if (name === "script") {
          scripts++
          if (/ld\+json/i.test(a.type ?? "") && ldBlocks.length < 10) ldJson = ""
        }
        if (name === "title" && !stack.some((o) => o.name === "svg")) inTitle = !seoTitle
        if (name === "meta") {
          const key = (a.name ?? "").toLowerCase()
          if (key === "description" && meta === null) meta = tidy(a.content ?? "") || null
          if ((key === "robots" || key === "googlebot") && /noindex|none/i.test(a.content ?? "")) noindex = true
        }
        if (name === "link" && /(^|\s)canonical(\s|$)/i.test(a.rel ?? "")) canonical ??= resolve(a.href)

        const isArticle = name === "article"
        const isMain = name === "main" || a.role === "main"
        const names = `${a.class ?? ""} ${a.id ?? ""}`.toLowerCase().split(/\s+/)
        const open: Open = {
          name,
          never: NEVER.has(name) || a.hidden !== undefined || /display\s*:\s*none/i.test(a.style ?? ""),
          chrome:
            // Old ASP.NET sites wrap the whole page in one form.
            (CHROME_TAGS.has(name) && !/^aspnetform$|^form1$/i.test(a.id ?? "")) ||
            CHROME_ROLES.has((a.role ?? "").toLowerCase()) ||
            // A <header> or <footer> inside the content belongs to it.
            ((name === "header" || name === "footer") && main === 0 && article === 0) ||
            (main === 0 && !isMain && name !== "body" && name !== "html" && names.some((n) => CHROME_NAMES.has(n))),
          main: isMain,
          article: isArticle,
          chromeOutside: chrome,
        }

        if (BLOCKS.has(name) || HEADINGS.has(name)) flush()
        if (HEADINGS.has(name)) heading = name
        if (name === "br") buffer += " "
        if (name === "a") {
          const href = resolve(a.href)
          if (href && allLinks.size < MAX_LINKS * 2) allLinks.add(href)
          link = href && never === 0 && chrome === 0 ? { href, text: "" } : null
        }
        if (name === "img" && never === 0 && chrome === 0) {
          const alt = tidy(a.alt ?? "")
          if (alt) {
            blocks.push({ kind: "alt", text: alt.slice(0, 300), main: main > 0 })
            if (link) link.text += ` ${alt}`
          }
        }
        if (VOID.has(name)) return
        stack.push(open)
        if (open.never) never++
        if (open.chrome) chrome++
        if (open.main) {
          // Whatever wraps <main>, its content is content.
          main++
          chrome = 0
        }
        if (open.article) article++
      },
      ontext(t) {
        if (ldJson !== null) {
          if (ldJson.length < 200_000) ldJson += t
          return
        }
        if (inTitle) {
          seoTitle += t
          return
        }
        if (skipped()) return
        buffer += t
        if (link) link.text += t
      },
      onclosetag(name) {
        if (VOID.has(name)) return
        if (name === "title") inTitle = false
        if (name === "script" && ldJson !== null) {
          ldBlocks.push(ldJson)
          ldJson = null
        }
        if (name === "a" && link) {
          const text = tidy(link.text)
          if (text && links.length < MAX_LINKS) links.push({ href: link.href, text: text.slice(0, 200), main: main > 0 })
          link = null
        }
        if (BLOCKS.has(name) || HEADINGS.has(name)) flush()
        if (heading === name) heading = null
        // The parser closes unclosed tags for us, so the top of the stack is this tag.
        const i = stack.map((o) => o.name).lastIndexOf(name)
        if (i < 0) return
        for (const o of stack.splice(i)) {
          if (o.never) never--
          if (o.chrome) chrome--
          if (o.main) {
            main--
            chrome = o.chromeOutside
          }
          if (o.article) article--
        }
      },
    },
    { decodeEntities: true, lowerCaseTags: true, lowerCaseAttributeNames: true },
  )
  parser.write(html)
  parser.end()
  flush()

  const mainWords = blocks.filter((b) => b.main && b.kind !== "alt").reduce((n, b) => n + countWords(b.text), 0)
  const useMain = mainWords >= 50
  // The main heading counts wherever it is on the page.
  const kept = blocks.filter((b) => !useMain || b.main || b.kind === "h1")

  const page = emptyPageText()
  page.seoTitle = tidy(seoTitle) || null
  page.meta = meta
  let chars = 0
  let cut = false
  let order = ""
  for (const b of kept) {
    if (chars + b.text.length > MAX_TEXT_CHARS) {
      cut = true
      break
    }
    chars += b.text.length
    if (b.kind === "h1") page.h1.push(b.text)
    else if (b.kind === "heading") page.headings.push(b.text)
    else if (b.kind === "alt") page.alts.push(b.text)
    else page.text.push(b.text)
    if (b.kind !== "alt") order += b.kind === "h1" ? "1" : b.kind === "heading" ? "h" : "t"
  }
  page.order = order
  page.links = links.filter((l) => !useMain || l.main).map(({ href, text }) => ({ href, text }))

  const words = [...page.h1, ...page.headings, ...page.text].reduce((n, b) => n + countWords(b), 0)
  return {
    page,
    head: {
      canonical,
      lang,
      noindex,
      allLinks: [...allLinks],
      jsOnly: words < 20 && scripts > 0 && /<div[^>]+id=["'](root|app|__next|__nuxt|___gatsby|svelte)["']/i.test(html),
      words,
      cut,
      schemaTypes: schemaTypesOf(ldBlocks),
    },
  }
}

/** The @type values in JSON-LD blocks, @graph included. Broken JSON is skipped. */
export function schemaTypesOf(blocks: string[]): string[] {
  const found = new Set<string>()
  const walk = (v: unknown, depth: number) => {
    if (depth > 4 || !v || typeof v !== "object" || found.size >= 20) return
    if (Array.isArray(v)) {
      for (const x of v.slice(0, 50)) walk(x, depth + 1)
      return
    }
    const o = v as Record<string, unknown>
    const t = o["@type"]
    for (const name of Array.isArray(t) ? t : [t]) {
      if (typeof name === "string" && /^[A-Za-z]{2,60}$/.test(name)) found.add(name)
    }
    if (o["@graph"]) walk(o["@graph"], depth + 1)
    if (o.mainEntity) walk(o.mainEntity, depth + 1)
  }
  for (const b of blocks) {
    try {
      walk(JSON.parse(b), 0)
    } catch {
      // not JSON
    }
  }
  return [...found]
}

/** An article's own HTML (no <main>, no menus) with the fields written beside it. */
export function readArticle(a: {
  title: string
  seoTitle: string | null
  meta: string | null
  bodyHtml: string
}): PageText {
  const { page } = readHtml(`<main>${a.bodyHtml}</main>`, "https://article.invalid/")
  // The article's title is the page's main heading on the site.
  page.h1 = [a.title, ...page.h1].filter((t) => t.trim())
  page.seoTitle = a.seoTitle?.trim() || a.title.trim() || null
  page.meta = a.meta?.trim() || null
  return page
}
