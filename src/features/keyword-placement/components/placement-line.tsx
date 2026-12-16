import Link from "next/link"

import { Target } from "@/components/icons"
import { clientHref } from "@/lib/navigation"
import { getPlacementSummary } from "../queries"

/**
 * Client Overview: "Keywords on the site: 14 of 20 · 3 have no target page". Renders nothing
 * until the client has tracked keywords and a page of the site has been read.
 */
export async function PlacementLine({ clientId, slug }: { clientId: string; slug: string }) {
  const s = await getPlacementSummary(clientId)
  if (!s || !s.keywords || !s.read) return null
  const missing = s.keywords - s.on_site
  return (
    <Link
      href={`${clientHref(slug, "rankings")}?tab=keywords${missing > 0 ? "&show=not_on_site" : s.no_target > 0 ? "&show=no_target" : ""}`}
      className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border bg-card px-3 py-2 text-sm hover:bg-muted/50"
    >
      <Target className="size-4 text-muted-foreground" aria-hidden />
      <span className="font-medium">Keywords on the site</span>
      <span className="text-muted-foreground tabular-nums">
        {s.on_site} of {s.keywords}
        {s.no_target > 0 && ` · ${s.no_target} ${s.no_target === 1 ? "has" : "have"} no target page`}
      </span>
    </Link>
  )
}
