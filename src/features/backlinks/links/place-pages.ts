import "server-only"

import { fetchMany, type PageSignals } from "../ai-search/fetcher"
import { opensForUs } from "../relevance"
import { recentPostOf, rulesLinkOf, type PostingPages } from "./posting"

/**
 * Opens weekly places for the 8 tests (links/posting.ts): the place, the page with its rules and
 * one post there. Sites that refuse automated visits aren't opened. Shared by the AI Search and
 * the check of a site added by hand.
 */
export async function openPlaces<T>(
  items: T[],
  of: (t: T) => { url: string; domain: string },
  concurrency: number,
): Promise<Map<T, PostingPages>> {
  const pages = await fetchMany(items.filter((t) => opensForUs(of(t).domain)), (t) => of(t).url, concurrency)
  const extra = [...pages].flatMap(([t, page]) =>
    page.status === "ok"
      ? [
          { t, what: "rules" as const, url: rulesLinkOf(page) },
          { t, what: "post" as const, url: recentPostOf(page) },
        ].filter((x): x is typeof x & { url: string } => x.url !== null)
      : [],
  )
  const more = await fetchMany(extra, (x) => x.url, concurrency)
  const read = new Map<T, PostingPages>(items.map((t) => [t, { page: pages.get(t) ?? null, rules: null, post: null }]))
  for (const [x, page] of more) read.get(x.t)![x.what] = page
  return read
}

/** What was read, as text for the prompt. The caller fences it as untrusted. */
export function pagesText(g: PostingPages): string {
  const part = (label: string, page: PageSignals | null, max: number) =>
    page?.status === "ok" ? `${label} (${page.finalUrl}):\n${page.title ?? ""}\n${page.text.slice(0, max)}` : ""
  return (
    [part("The place", g.page, 3000), part("Its rules page", g.rules, 2500), part("One post there", g.post, 1200)]
      .filter(Boolean)
      .join("\n\n") || "(not opened)"
  )
}
