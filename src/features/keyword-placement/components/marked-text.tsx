import { Fragment, type ReactNode } from "react"

import { findKeywords, type CompiledKeyword } from "@/lib/keyword-match/match"

/**
 * Plain text with tracked keywords marked as in the article editor. The text comes from a
 * website, so it is only ever shown as text.
 */
export function MarkedText({
  text,
  keywords,
  strongId = null,
  lang,
}: {
  text: string
  keywords: CompiledKeyword[]
  /** This keyword gets the stronger yellow. */
  strongId?: string | null
  lang?: string | null
}) {
  const spans: { start: number; end: number; exact: boolean; ids: string[] }[] = []
  const found = findKeywords(text, keywords, lang)
  for (const level of ["exact", "close"] as const) {
    for (const m of found) {
      if (m.level !== level) continue
      for (const p of m.parts) {
        const over = spans.find((s) => p.start < s.end && p.end > s.start)
        if (!over) {
          spans.push({ ...p, exact: level === "exact", ids: [m.id] })
        } else if (over.exact === (level === "exact")) {
          over.start = Math.min(over.start, p.start)
          over.end = Math.max(over.end, p.end)
          if (!over.ids.includes(m.id)) over.ids.push(m.id)
        }
      }
    }
  }
  spans.sort((a, b) => a.start - b.start)

  const name = (id: string) => keywords.find((k) => k.id === id)?.phrase
  const out: ReactNode[] = []
  let at = 0
  for (const s of spans) {
    if (s.start < at) continue
    out.push(<Fragment key={`t${at}`}>{text.slice(at, s.start)}</Fragment>)
    const title = `${s.exact ? "Keyword" : "Close match"}: ${s.ids.map(name).filter(Boolean).join(" · ")}`
    out.push(
      s.exact ? (
        <mark key={`m${s.start}`} title={title} className={strongId && s.ids.includes(strongId) ? "kw-mark kw-mark-focus" : "kw-mark"}>
          {text.slice(s.start, s.end)}
        </mark>
      ) : (
        <span key={`m${s.start}`} title={title} className="kw-mark-close">
          {text.slice(s.start, s.end)}
        </span>
      ),
    )
    at = s.end
  }
  out.push(<Fragment key="end">{text.slice(at)}</Fragment>)
  return <>{out}</>
}
