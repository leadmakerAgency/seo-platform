"use client"

import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"
import { toast } from "sonner"

import { ArrowRight, Plus, Trash2, Undo2 } from "@/components/icons"
import { StatusTag } from "@/components/common/status"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { formatRelative } from "@/lib/format"
import { addWpRedirect, deleteWpRedirect, undoWpRedirectChange } from "../../site-actions"
import type { DeletedPage, SiteChange, WpRedirect } from "../../site-tools"

const CODE_LABEL: Record<number, string> = {
  301: "Permanent (301)",
  302: "Temporary (302)",
  410: "Gone (410)",
}

/** The old address a change was about, lowercased. */
function changeSource(c: SiteChange): string {
  const r = (c.action === "create" ? c.after : c.before) ?? c.fields
  return typeof r.source === "string" ? r.source.toLowerCase() : ""
}

/** A redirect target as a link: paths on the site are opened on the site. */
function TargetLink({ target, homeUrl }: { target: string; homeUrl: string }) {
  if (!target) return <span className="text-muted-foreground">Gone</span>
  const href = target.startsWith("/") ? `${homeUrl.replace(/\/+$/, "")}${target}` : target
  return (
    <a href={href} target="_blank" rel="noreferrer" className="break-all hover:underline">
      {target}
    </a>
  )
}

export function RedirectsPanel({
  connectionId,
  homeUrl,
  backend,
  max,
  redirects,
  suggestions,
  changes,
  canEdit,
  editBlocked,
}: {
  connectionId: string
  homeUrl: string
  backend: "redirection" | "lmc"
  max: number
  redirects: WpRedirect[]
  suggestions: DeletedPage[]
  changes: SiteChange[]
  canEdit: boolean
  editBlocked: string | null
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [source, setSource] = useState("")
  const [target, setTarget] = useState("")
  const [code, setCode] = useState("301")
  const [livePage, setLivePage] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const editable = canEdit && !editBlocked
  const home = homeUrl.replace(/\/+$/, "")

  const add = (force = false) =>
    start(async () => {
      setBusy("add")
      const r = await addWpRedirect(connectionId, {
        source,
        target,
        code: Number(code),
        force,
      })
      setBusy(null)
      if (!r.ok) {
        if (r.fieldErrors?.live_page) setLivePage(r.error)
        else toast.error(r.error)
        return
      }
      setLivePage(null)
      setSource("")
      setTarget("")
      toast.success(code === "410" ? "Marked as gone on the site." : "Redirect added on the site.")
      router.refresh()
    })

  const remove = (r: WpRedirect) =>
    start(async () => {
      setBusy(`del-${r.id}`)
      const res = await deleteWpRedirect(connectionId, r.id)
      setBusy(null)
      if (!res.ok) toast.error(res.error)
      else toast.success("Redirect removed from the site.")
      router.refresh()
    })

  const undo = (c: SiteChange) =>
    start(async () => {
      setBusy(`undo-${c.id}`)
      const res = await undoWpRedirectChange(c.id)
      setBusy(null)
      if (!res.ok) toast.error(res.error)
      else toast.success("Undone on the site.")
      router.refresh()
    })

  return (
    <div className="flex flex-col gap-6">
      <p className="max-w-[75ch] text-sm text-muted-foreground">
        {backend === "redirection"
          ? "This site uses the Redirection plugin: redirects added here go into its “LeadMaker” group, so the client sees them there too."
          : "Redirects added here are kept by the LeadMaker Connector on the site and keep working if the client switches off “Manage redirects”."}{" "}
        Old addresses are matched without their query string, ignoring capitals and a trailing
        slash.
      </p>

      {editable && (
        <form
          className="flex flex-col gap-3 rounded-lg border bg-card p-4"
          onSubmit={(e) => {
            e.preventDefault()
            setLivePage(null)
            add(false)
          }}
        >
          <h2 className="text-[15px] font-semibold">Add a redirect</h2>
          <div className="grid gap-3 md:grid-cols-[1fr_1fr_12rem_auto] md:items-end">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="redirect-source">Old address</Label>
              <Input
                id="redirect-source"
                value={source}
                onChange={(e) => {
                  setSource(e.target.value)
                  setLivePage(null)
                }}
                placeholder="/old-page"
                maxLength={300}
                required
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="redirect-target">Goes to</Label>
              <Input
                id="redirect-target"
                value={code === "410" ? "" : target}
                onChange={(e) => setTarget(e.target.value)}
                placeholder={code === "410" ? "Nothing: the page is gone" : "/new-page or https://…"}
                disabled={code === "410"}
                maxLength={2000}
                required={code !== "410"}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="redirect-code">Type</Label>
              <Select value={code} onValueChange={setCode}>
                <SelectTrigger id="redirect-code" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[301, 302, 410].map((c) => (
                    <SelectItem key={c} value={String(c)}>
                      {CODE_LABEL[c]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button type="submit" disabled={pending}>
              <Plus />
              {busy === "add" ? "Adding…" : "Add"}
            </Button>
          </div>
          {livePage && (
            <div className="flex flex-wrap items-center gap-3 rounded-md border border-warning/30 bg-warning-soft px-3 py-2 text-sm">
              <span>{livePage}</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={pending}
                onClick={() => add(true)}
              >
                Redirect anyway
              </Button>
            </div>
          )}
        </form>
      )}

      {redirects.length === 0 ? (
        <div className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">
          No redirects from LeadMaker on this site yet.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full text-sm">
            <thead className="border-b text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium">Old address</th>
                <th className="px-4 py-2 font-medium">Goes to</th>
                <th className="px-4 py-2 font-medium">Type</th>
                <th className="px-4 py-2 text-right font-medium">Visits</th>
                <th className="w-10 px-2 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {redirects.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-2 align-top">
                    <a
                      href={`${home}${r.source}`}
                      target="_blank"
                      rel="noreferrer"
                      className="break-all hover:underline"
                    >
                      {r.source}
                    </a>
                  </td>
                  <td className="px-4 py-2 align-top">
                    <TargetLink target={r.target} homeUrl={homeUrl} />
                  </td>
                  <td className="px-4 py-2 align-top whitespace-nowrap text-muted-foreground">
                    {r.code === 410 ? "Gone" : r.code === 302 ? "Temporary" : "Permanent"}
                  </td>
                  <td className="px-4 py-2 text-right align-top tabular-nums">
                    {r.hits.toLocaleString()}
                    {r.lastHit && (
                      <div className="text-xs text-muted-foreground">
                        last {formatRelative(r.lastHit)}
                      </div>
                    )}
                  </td>
                  <td className="px-2 py-1 align-top">
                    {editable && (
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Remove the redirect from ${r.source}`}
                            disabled={pending}
                          >
                            <Trash2 />
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Remove the redirect from {r.source}?</AlertDialogTitle>
                            <AlertDialogDescription>
                              Visitors and search engines going to the old address will get a
                              “page not found” again. You can undo this below.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction variant="destructive" onClick={() => remove(r)}>
                              Remove
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {redirects.length >= max && (
            <p className="border-t px-4 py-2 text-xs text-muted-foreground">
              Showing the newest {max.toLocaleString()}.
            </p>
          )}
        </div>
      )}

      {editable && suggestions.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-[15px] font-semibold">Deleted pages without a redirect</h2>
          <p className="max-w-[75ch] text-sm text-muted-foreground">
            These pages disappeared from the site in the last 90 days. Links to them now land on
            “page not found”; send them to the closest page instead.
          </p>
          <ul className="divide-y rounded-lg border bg-card">
            {suggestions.map((s) => (
              <li key={s.path} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm">
                <span className="font-medium">{s.title || s.path}</span>
                <span className="break-all text-muted-foreground">{s.path}</span>
                <span className="text-xs text-muted-foreground">
                  deleted {formatRelative(s.deletedAt)}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  className="ml-auto"
                  onClick={() => {
                    setSource(s.path)
                    setCode("301")
                    setLivePage(null)
                    document.getElementById("redirect-target")?.focus()
                  }}
                >
                  Redirect…
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {changes.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-[15px] font-semibold">Recent changes</h2>
          <ul className="divide-y rounded-lg border bg-card">
            {changes.map((c, i) => {
              const r = (c.action === "create" ? c.after : c.before) ?? c.fields
              const src = typeof r.source === "string" ? r.source : ""
              const tgt = typeof r.target === "string" ? r.target : ""
              // Only the newest change to an old address can be undone: an older one was
              // overtaken (its redirect was removed or added again since).
              const newest = !changes.slice(0, i).some((o) => changeSource(o) === src.toLowerCase())
              return (
                <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm">
                  <span>
                    {c.isUndo ? "Undo: " : ""}
                    {c.action === "create" ? "Added" : "Removed"}{" "}
                    <span className="break-all">{src}</span>
                    {tgt && (
                      <>
                        {" "}
                        <ArrowRight className="inline size-3.5 text-muted-foreground" aria-label="to" />{" "}
                        <span className="break-all">{tgt}</span>
                      </>
                    )}
                  </span>
                  <span className="text-muted-foreground">
                    {c.actor ?? "Someone"} · {formatRelative(c.createdAt)}
                  </span>
                  {c.undone && <StatusTag tone="neutral">Undone</StatusTag>}
                  {editable && !c.undone && !c.isUndo && newest && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="ml-auto"
                      disabled={pending}
                      onClick={() => undo(c)}
                    >
                      <Undo2 />
                      {busy === `undo-${c.id}` ? "Undoing…" : "Undo"}
                    </Button>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      )}
    </div>
  )
}
