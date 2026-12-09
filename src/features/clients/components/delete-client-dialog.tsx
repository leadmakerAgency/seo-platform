"use client"

import { Ellipsis, LoaderCircle, Trash2, TriangleAlert } from "@/components/icons"
import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { formatDate } from "@/lib/format"
import { cn } from "@/lib/utils"

import { loadDeletePreview, requestClientDelete, type DeletePreview } from "../delete-actions"

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`

/** What goes with the client, in plain words; empty groups are left out. */
function dataLines(c: DeletePreview["counts"]) {
  return [
    c.keywords && plural(c.keywords, "tracked keyword"),
    c.rankChecks && plural(c.rankChecks, "ranking check"),
    c.aiRuns && plural(c.aiRuns, "AI visibility check"),
    c.backlinks && plural(c.backlinks, "backlink place"),
    c.articles && plural(c.articles, "article"),
    c.posts && plural(c.posts, "post"),
    c.reviews && plural(c.reviews, "review"),
    c.reports && plural(c.reports, "monthly report"),
    c.requests && plural(c.requests, "client request"),
    c.workItems && plural(c.workItems, "logged work item"),
    c.files && plural(c.files, "file"),
    c.tasksOnlyHere && plural(c.tasksOnlyHere, "task for this client only", "tasks for this client only"),
  ].filter(Boolean) as string[]
}

/** Overview ⋯ menu → Delete client (admins). docs/plans/client-delete.md. */
export function ClientMenu({ clientId, clientName }: { clientId: string; clientName: string }) {
  const [open, setOpen] = useState(false)
  const [round, setRound] = useState(0)
  const [preview, setPreview] = useState<DeletePreview | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [loading, startLoading] = useTransition()

  function start() {
    setRound((n) => n + 1)
    setPreview(null)
    setLoadError(null)
    setOpen(true)
    startLoading(async () => {
      const r = await loadDeletePreview(clientId)
      if (r.ok) setPreview(r.data)
      else setLoadError(r.error)
    })
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon" aria-label="More actions">
            <Ellipsis />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem variant="destructive" onSelect={start}>
            <Trash2 />
            Delete client…
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <DeleteClientDialog
        key={round}
        clientId={clientId}
        clientName={clientName}
        open={open}
        onOpenChange={setOpen}
        preview={preview}
        loadError={loadError}
        loading={loading}
      />
    </>
  )
}

function DeleteClientDialog({
  clientId,
  clientName,
  open,
  onOpenChange,
  preview,
  loadError,
  loading,
}: {
  clientId: string
  clientName: string
  open: boolean
  onOpenChange: (open: boolean) => void
  preview: DeletePreview | null
  loadError: string | null
  loading: boolean
}) {
  const router = useRouter()
  const [typed, setTyped] = useState("")
  const [now, setNow] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, startDelete] = useTransition()

  const matches = typed.trim().toLowerCase() === clientName.trim().toLowerCase()
  const blocked = (preview?.running.length ?? 0) > 0
  const lines = preview ? dataLines(preview.counts) : []
  const scheduled = preview?.scheduled
  const outside = preview?.outside

  function submit() {
    setError(null)
    startDelete(async () => {
      const r = await requestClientDelete({ clientId, name: typed, now })
      if (!r.ok) {
        setError(r.error)
        return
      }
      onOpenChange(false)
      if (r.data.notCancelled.length) {
        toast.warning(`Some scheduled items weren't cancelled. Check them by hand: ${r.data.notCancelled.join("; ")}`, {
          duration: 15000,
        })
      }
      if (r.data.now) {
        toast.success(`${clientName} is being deleted now.`)
        router.push("/dashboard")
      } else {
        toast.success(`${clientName} will be deleted on ${formatDate(r.data.deleteAfter)}. You can restore it until then.`)
        router.refresh()
      }
    })
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !pending && onOpenChange(next)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Delete {clientName}?</DialogTitle>
          <DialogDescription>
            The client is hidden and all its automatic work stops straight away. Admins can restore it for 7 days, then
            everything is deleted for good.
          </DialogDescription>
        </DialogHeader>

        {loading && !preview && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <LoaderCircle className="animate-spin" aria-hidden />
            Loading what will be deleted…
          </p>
        )}
        {loadError && (
          <p role="alert" className="text-sm text-danger">
            {loadError}
          </p>
        )}

        {preview && (
          <div className="flex flex-col gap-4 text-sm">
            {blocked && (
              <div className="flex gap-3 rounded-lg border border-warning/30 bg-warning-soft p-3" role="alert">
                <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
                <p>
                  Wait for this to finish first: {preview.running.join(", ")}. Then try again.
                </p>
              </div>
            )}

            <div>
              <p className="font-medium">What will be deleted</p>
              <p className="mt-1 text-muted-foreground">
                {lines.length ? `${lines.join(", ")}, plus the client's settings and history.` : "The client's settings and history. There's no other data yet."}
                {preview.counts.tasksShared > 0 &&
                  ` ${plural(preview.counts.tasksShared, "task")} shared with other clients ${preview.counts.tasksShared === 1 ? "stays" : "stay"}.`}{" "}
                Costs already spent stay in the cost history.
              </p>
            </div>

            {scheduled && scheduled.posts + scheduled.articles + scheduled.reviewRequests > 0 && (
              <div>
                <p className="font-medium">Cancelled now</p>
                <p className="mt-1 text-muted-foreground">
                  {[
                    scheduled.posts && plural(scheduled.posts, "scheduled post"),
                    scheduled.articles && plural(scheduled.articles, "scheduled article"),
                    scheduled.reviewRequests && plural(scheduled.reviewRequests, "queued review request"),
                  ]
                    .filter(Boolean)
                    .join(", ")}
                  . Restoring the client doesn&apos;t bring them back.
                </p>
              </div>
            )}

            {outside && (outside.zernio || outside.wpSites.length > 0 || outside.gitRepos.length > 0) && (
              <div>
                <p className="font-medium">Outside the app</p>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-muted-foreground">
                  {outside.zernio && (
                    <li>
                      The Zernio profile is deleted
                      {outside.zernioAccounts > 0 && ` and ${plural(outside.zernioAccounts, "connected account")} disconnected`}.
                    </li>
                  )}
                  {outside.zernioArticles > 0 && (
                    <li>
                      Images inside {plural(outside.zernioArticles, "article")} on WordPress are kept, so the live pages
                      still show them.
                    </li>
                  )}
                  {outside.wpSites.map((site) => (
                    <li key={site}>The LeadMaker plugin on {site} is told to disconnect. The client can then remove it.</li>
                  ))}
                  {outside.gitRepos.map((repo) => (
                    <li key={repo}>
                      Our access to {repo} is removed. The client can uninstall the GitHub app.
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 font-medium">When</legend>
              {[
                { value: false, title: "Delete in 7 days", note: "Recommended. Any admin can restore it until then." },
                {
                  value: true,
                  title: "Delete now",
                  note: "For test clients, or to stop Zernio billing at once. Can't be undone.",
                },
              ].map((o) => (
                <label
                  key={o.title}
                  className={cn(
                    "flex cursor-pointer gap-3 rounded-lg border p-3",
                    now === o.value ? "border-ring bg-muted/50" : "border-border",
                  )}
                >
                  <input
                    type="radio"
                    name="delete-when"
                    className="mt-1"
                    checked={now === o.value}
                    onChange={() => setNow(o.value)}
                  />
                  <span>
                    <span className="block font-medium">{o.title}</span>
                    <span className="block text-muted-foreground">{o.note}</span>
                  </span>
                </label>
              ))}
            </fieldset>

            <div className="flex flex-col gap-2">
              <Label htmlFor="delete-confirm-name">
                Type <span className="font-semibold">{clientName}</span> to confirm
              </Label>
              <Input
                id="delete-confirm-name"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                autoComplete="off"
                disabled={blocked}
              />
            </div>

            {error && (
              <p role="alert" className="text-danger">
                {error}
              </p>
            )}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={submit} disabled={!preview || blocked || !matches || pending}>
            {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <Trash2 />}
            {now ? "Delete now" : "Delete in 7 days"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
