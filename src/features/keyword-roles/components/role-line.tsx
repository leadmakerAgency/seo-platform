import Link from "next/link"

import { FileText } from "@/components/icons"
import { clientHref } from "@/lib/navigation"
import { getRoleSummary } from "../queries"

/**
 * Client Overview: "Where keywords belong: 14 site pages · 5 articles (2 without one) · 1 mixed".
 * Renders nothing until a keyword's role is worked out.
 */
export async function RoleLine({ clientId, slug }: { clientId: string; slug: string }) {
  const s = await getRoleSummary(clientId)
  if (!s) return null
  const base = `${clientHref(slug, "rankings")}?tab=keywords`
  const parts = [
    s.page ? `${s.page} for site pages` : null,
    s.article ? `${s.article} for articles${s.articleGaps ? ` (${s.articleGaps} without one yet)` : ""}` : null,
    s.mixed ? `${s.mixed} mixed` : null,
    s.offTopic ? `${s.offTopic} not about the client` : null,
  ].filter(Boolean)
  return (
    <Link
      href={s.articleGaps ? `${base}&show=articles` : s.mixed ? `${base}&show=mixed` : base}
      className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border bg-card px-3 py-2 text-sm hover:bg-muted/50"
    >
      <FileText className="size-4 text-muted-foreground" aria-hidden />
      <span className="font-medium">Where keywords belong</span>
      <span className="text-muted-foreground tabular-nums">{parts.join(" · ")}</span>
    </Link>
  )
}
