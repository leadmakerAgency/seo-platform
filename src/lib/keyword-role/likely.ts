/**
 * A quick guess at where a keyword that isn't tracked yet would belong, from its wording and
 * DataForSEO's intent only (no Google results): research and scan suggestions show it. Tracked
 * keywords get the full decision (decide.ts) instead.
 */
import { wordingOf } from "./words"

export function likelyGroup(phrase: string, intent: string | null | undefined, lang?: string): "page" | "article" | null {
  const w = wordingOf(phrase, lang)
  const articleWords = w.article.length > 0 || w.question
  const pageWords = w.page.length > 0 || w.contact.length > 0 || w.nearMe
  if (articleWords && !pageWords) return "article"
  if (pageWords && !articleWords) return "page"
  if (articleWords && pageWords) return null
  if (intent === "transactional" || intent === "commercial" || intent === "navigational") return "page"
  if (intent === "informational") return "article"
  return null
}
