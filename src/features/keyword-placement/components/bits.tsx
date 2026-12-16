import { StatusTag, type Tone } from "@/components/common/status"
import { ZONE_LABEL, ZONES, type ZoneCounts } from "@/lib/keyword-match/zones"
import { cn } from "@/lib/utils"
import type { PageState } from "../types"

/** Where on the page a keyword is: "SEO title", "Main heading", "Text ×4". */
export function ZoneTags({ zones }: { zones: ZoneCounts }) {
  return (
    <span className="flex flex-wrap gap-1">
      {ZONES.filter((z) => zones[z]).map((z) => {
        const { exact, close } = zones[z]!
        return (
          <span
            key={z}
            title={exact ? `${exact} word for word${close ? `, ${close} close` : ""}` : "Close match: the words are there, not in this order"}
            className={cn(
              "rounded-sm px-1.5 py-px text-xs",
              exact ? "bg-keyword text-foreground" : "border border-dashed border-keyword-line text-muted-foreground",
            )}
          >
            {ZONE_LABEL[z]}
            {exact + close > 1 && <span className="tabular-nums"> ×{exact + close}</span>}
            {!exact && <span className="sr-only"> (close match)</span>}
          </span>
        )
      })}
    </span>
  )
}

export const PAGE_STATE: Record<PageState, { label: string; tone: Tone; help: string }> = {
  ok: { label: "Read", tone: "success", help: "The page was read." },
  new: { label: "Waiting", tone: "neutral", help: "Found, not read yet." },
  error: { label: "Trying again", tone: "warning", help: "The page didn't answer properly. It's tried again later; what was read before still counts." },
  gone: { label: "Gone", tone: "danger", help: "The page doesn't exist any more." },
  moved: { label: "Moved", tone: "neutral", help: "This address leads to another page, which is in the list on its own." },
  blocked: { label: "Blocked", tone: "warning", help: "The website refused us, usually through a firewall. Ask for visitors named LeadMakerBot to be allowed." },
  robots: { label: "Not allowed", tone: "warning", help: "The site's robots.txt asks us not to read this page." },
  js_only: { label: "Needs JavaScript", tone: "warning", help: "The page is empty until JavaScript runs, so its text can't be read." },
  not_html: { label: "Not a page", tone: "neutral", help: "The address is a file, not a web page." },
}

export function PageStateTag({ state, noindex }: { state: PageState; noindex?: boolean }) {
  return (
    <span className="flex flex-wrap gap-1">
      <span title={PAGE_STATE[state].help}>
        <StatusTag tone={PAGE_STATE[state].tone}>{PAGE_STATE[state].label}</StatusTag>
      </span>
      {noindex && (
        <span title="The page asks Google not to list it (noindex), so keywords on it can't rank.">
          <StatusTag tone="warning">Hidden from Google</StatusTag>
        </span>
      )}
    </span>
  )
}
