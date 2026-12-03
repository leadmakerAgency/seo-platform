"use client"

import { useRouter } from "next/navigation"
import { useTransition } from "react"
import { toast } from "sonner"

import { Loader2, RefreshCw } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { syncWpSite } from "../../actions"

/** The On-page SEO page's header actions: the site (when the client has several) and Sync now. */
export function OnPageToolbar({
  connectionId,
  canSync,
  sites,
  currentSite,
}: {
  connectionId: string
  canSync: boolean
  sites: { id: string; host: string; href: string }[] | null
  currentSite: string
}) {
  const router = useRouter()
  const [pending, start] = useTransition()

  const sync = () =>
    start(async () => {
      const r = await syncWpSite(connectionId)
      if (!r.ok) toast.error(r.error)
      else if (r.data.message) toast.info(r.data.message)
      else
        toast.success(
          r.data.done
            ? `Read ${r.data.stored} changed ${r.data.stored === 1 ? "page" : "pages"}.`
            : "Reading the site. Large sites continue in the background.",
        )
      router.refresh()
    })

  return (
    <>
      {sites && (
        <select
          aria-label="Website"
          className="h-8 rounded-md border border-input bg-background px-2 text-sm"
          value={currentSite}
          onChange={(e) => {
            const s = sites.find((x) => x.id === e.target.value)
            if (s) router.push(s.href)
          }}
        >
          {sites.map((s) => (
            <option key={s.id} value={s.id}>
              {s.host}
            </option>
          ))}
        </select>
      )}
      {canSync && (
        <Button variant="outline" disabled={pending} onClick={sync}>
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : <RefreshCw aria-hidden />}
          {pending ? "Reading the site…" : "Sync now"}
        </Button>
      )}
    </>
  )
}
