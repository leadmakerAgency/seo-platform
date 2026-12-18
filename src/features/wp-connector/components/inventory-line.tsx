import Link from "next/link"

import { CircleAlert, Plug } from "@/components/icons"
import { clientHref } from "@/lib/navigation"
import { getWpInventorySummary } from "../queries"

/**
 * Client Overview: "On-page SEO: 34 pages · 12 with issues", from the LeadMaker Connector's page
 * inventory. Renders nothing for a client without a connector site.
 */
export async function WpInventoryLine({ clientId, slug }: { clientId: string; slug: string }) {
  const s = await getWpInventorySummary(clientId)
  if (!s) return null
  const href = clientHref(slug, "connections")
  return (
    <div className="flex flex-col gap-2">
      {s.discouraged && (
        <Link
          href={href}
          className="flex items-start gap-2 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm font-medium text-danger hover:bg-danger/15"
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          The website is hidden from Google: WordPress&apos;s “Discourage search engines” setting is
          on.
        </Link>
      )}
      <Link
        href={href}
        className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border bg-card px-3 py-2 text-sm hover:bg-muted/50"
      >
        <Plug className="size-4 text-muted-foreground" aria-hidden />
        <span className="font-medium">WordPress On-Page SEO</span>
        <span className="text-muted-foreground">
          {s.pages.toLocaleString()} {s.pages === 1 ? "page" : "pages"}
          {" · "}
          {s.withIssues ? `${s.withIssues.toLocaleString()} with issues` : "no issues found"}
          {s.critical ? ` · ${s.critical} hidden from Google` : ""}
        </span>
      </Link>
    </div>
  )
}
