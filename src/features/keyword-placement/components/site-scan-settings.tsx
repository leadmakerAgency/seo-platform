"use client"

import { useState, useTransition } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { saveSiteScanSettings } from "../actions"
import type { SiteScan } from "../types"

const lines = (s: string) =>
  s
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)

/** Rankings → Settings → Pages on the site: which pages are read for keywords (plan section 6d). */
export function SiteScanSettings({ clientId, settings: s }: { clientId: string; settings: SiteScan["settings"] }) {
  const [enabled, setEnabled] = useState(s?.enabled ?? true)
  const [limit, setLimit] = useState(String(s?.page_limit ?? 500))
  const [skip, setSkip] = useState((s?.skip_patterns ?? []).join("\n"))
  const [maps, setMaps] = useState((s?.extra_sitemaps ?? []).join("\n"))
  const [pending, start] = useTransition()

  return (
    <section className="flex flex-col gap-4 rounded-lg border bg-card p-4">
      <div className="flex flex-col gap-0.5">
        <h2 className="text-[15px] font-semibold">Pages on the site</h2>
        <p className="max-w-[72ch] text-sm text-muted-foreground">
          Once a week the client&apos;s website is read to see where each keyword appears (Rankings → On the site). It
          costs nothing and reads one page a second.
        </p>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <Checkbox checked={enabled} onCheckedChange={(v) => setEnabled(v === true)} />
        Read the website every week
      </label>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="scan-limit">Pages to read, at most</Label>
        <Input id="scan-limit" inputMode="numeric" className="w-32" value={limit} onChange={(e) => setLimit(e.target.value.replace(/\D/g, "").slice(0, 4))} />
        <p className="text-xs text-muted-foreground">10 to 2,000. The home page, target pages and pages in the menu come first.</p>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="scan-skip">Leave out addresses with</Label>
        <Textarea id="scan-skip" rows={3} className="max-w-xl font-mono text-[13px]" value={skip} onChange={(e) => setSkip(e.target.value)} placeholder={"/shop/\n/de/*"} />
        <p className="text-xs text-muted-foreground">
          One a line. <code>/shop/</code> leaves out every address containing it; <code>/de/*</code> only those starting with
          it. Tags, categories, feeds, carts and logins are always left out.
        </p>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="scan-maps">Extra sitemaps</Label>
        <Textarea id="scan-maps" rows={2} className="max-w-xl font-mono text-[13px]" value={maps} onChange={(e) => setMaps(e.target.value)} placeholder="https://example.com/pages.xml" />
        <p className="text-xs text-muted-foreground">Only needed when the site&apos;s own sitemap isn&apos;t found.</p>
      </div>
      <div>
        <Button
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await saveSiteScanSettings(clientId, { enabled, pageLimit: Number(limit), skipPatterns: lines(skip), extraSitemaps: lines(maps) })
              if (r.ok) toast.success(enabled ? "Saved. The site is read again with these rules within 10 minutes." : "Saved. The site isn't read any more.")
              else toast.error(r.error)
            })
          }
        >
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
    </section>
  )
}
