"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"
import { toast } from "sonner"

import { ExternalLink, Send, Trash2 } from "@/components/icons"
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
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { formatRelative } from "@/lib/format"
import { BUSINESS_TYPES } from "../../schema-build"
import { removeWpSchema, sendWpSchema } from "../../site-actions"
import type { SchemaView } from "../../site-tools"

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

export function SchemaPanel({
  connectionId,
  homeUrl,
  view,
  profileHref,
  canEdit,
  editBlocked,
}: {
  connectionId: string
  homeUrl: string
  view: SchemaView
  profileHref: string
  canEdit: boolean
  editBlocked: string | null
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [busy, setBusy] = useState<"send" | "remove" | null>(null)
  const [type, setType] = useState(view.type)
  const [where, setWhere] = useState<"front" | "all">(view.where)
  const editable = canEdit && !editBlocked
  const preview = view.built.schema ? { ...view.built.schema, "@type": type } : null
  const onSite = view.onSite?.schema ?? null
  const upToDate = !!onSite && !!preview && same(onSite, preview) && view.onSite?.where === where
  const required = view.built.gaps.filter((g) => g.required)
  const recommended = view.built.gaps.filter((g) => !g.required)
  const richTest = `https://search.google.com/test/rich-results?url=${encodeURIComponent(homeUrl)}`

  const send = () =>
    start(async () => {
      setBusy("send")
      const r = await sendWpSchema(connectionId, { type, where })
      setBusy(null)
      if (!r.ok) toast.error(r.error)
      else toast.success("Sent. The business details are on the site.")
      router.refresh()
    })
  const remove = () =>
    start(async () => {
      setBusy("remove")
      const r = await removeWpSchema(connectionId)
      setBusy(null)
      if (!r.ok) toast.error(r.error)
      else toast.success("Removed from the site.")
      router.refresh()
    })

  const sendButton = (
    <Button disabled={pending || !preview || upToDate} onClick={view.other ? undefined : send}>
      <Send />
      {busy === "send" ? "Sending…" : onSite ? "Update on the site" : "Send to site"}
    </Button>
  )

  return (
    <div className="flex flex-col gap-6">
      <p className="max-w-[75ch] text-sm text-muted-foreground">
        The client&apos;s name, address, phone and opening hours as LocalBusiness structured data,
        built from the business profile. Google uses it to understand the business; it
        doesn&apos;t show on the page.
      </p>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium">On the site:</span>
        {view.siteError ? (
          <span className="text-muted-foreground">{view.siteError}</span>
        ) : onSite ? (
          <>
            <StatusTag tone={view.onSite?.printing ? "success" : "warning"}>
              {view.onSite?.printing ? "Shown" : "Stored, not shown"}
            </StatusTag>
            <span className="text-muted-foreground">
              {view.onSite?.where === "all" ? "on every page" : "on the home page"}
              {view.onSite?.updatedAt ? ` · sent ${formatRelative(view.onSite.updatedAt)}` : ""}
            </span>
            {onSite && preview && !same(onSite, preview) && (
              <StatusTag tone="warning">Profile changed since</StatusTag>
            )}
          </>
        ) : (
          <span className="text-muted-foreground">nothing</span>
        )}
      </div>

      {view.other && (
        <p className="rounded-md border border-warning/30 bg-warning-soft px-3 py-2 text-sm">
          {view.other.provider ?? "Another plugin or the theme"} already shows{" "}
          {view.other.types.join(", ")} structured data on the home page. Two copies can confuse
          Google: send this only if that one is wrong or incomplete.
        </p>
      )}

      {(required.length > 0 || recommended.length > 0) && (
        <div className="flex flex-col gap-1 text-sm">
          {required.length > 0 && (
            <p>
              <span className="font-medium text-danger">Needed first:</span>{" "}
              {required.map((g) => g.label).join(", ")}.
            </p>
          )}
          {recommended.length > 0 && (
            <p className="text-muted-foreground">
              Worth adding: {recommended.map((g) => g.label.toLowerCase()).join(", ")}.
            </p>
          )}
          <Link href={profileHref} className="w-fit font-medium text-brand hover:underline">
            Edit the business profile
          </Link>
        </div>
      )}

      <div className="flex flex-wrap items-end gap-3 rounded-lg border bg-card p-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="schema-type">Business type</Label>
          <Select value={type} onValueChange={setType} disabled={!editable}>
            <SelectTrigger id="schema-type" className="w-64">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {BUSINESS_TYPES.map((t) => (
                <SelectItem key={t.value} value={t.value}>
                  {t.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="schema-where">Show on</Label>
          <Select
            value={where}
            onValueChange={(v) => setWhere(v === "all" ? "all" : "front")}
            disabled={!editable}
          >
            <SelectTrigger id="schema-where" className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="front">The home page</SelectItem>
              <SelectItem value="all">Every page</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {editable &&
          (view.other ? (
            <AlertDialog>
              <AlertDialogTrigger asChild>{sendButton}</AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Send a second copy?</AlertDialogTitle>
                  <AlertDialogDescription>
                    {view.other.provider ?? "Another plugin or the theme"} already shows business
                    structured data. Send this one only if that one is wrong or incomplete.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={send}>Send anyway</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          ) : (
            sendButton
          ))}
        {editable && onSite && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="outline" disabled={pending}>
                <Trash2 />
                {busy === "remove" ? "Removing…" : "Remove from the site"}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Remove the business details?</AlertDialogTitle>
                <AlertDialogDescription>
                  The structured data is taken off the site&apos;s pages. You can send it again
                  any time.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction variant="destructive" onClick={remove}>
                  Remove
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
        <Button asChild variant="ghost" className="ml-auto">
          <a href={richTest} target="_blank" rel="noreferrer">
            <ExternalLink />
            Test in Google&apos;s Rich Results Test
          </a>
        </Button>
      </div>
      {upToDate && (
        <p className="-mt-3 text-sm text-muted-foreground">The site has this version already.</p>
      )}

      {preview ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-[15px] font-semibold">What is sent</h2>
          <pre className="max-h-[28rem] overflow-auto rounded-lg border bg-muted/40 p-4 text-xs leading-relaxed">
            {JSON.stringify(preview, null, 2)}
          </pre>
        </section>
      ) : (
        <div className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">
          Fill in the business profile first: the schema needs the business name and address.
        </div>
      )}

      {view.changes.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-[15px] font-semibold">Recent changes</h2>
          <ul className="divide-y rounded-lg border bg-card">
            {view.changes.map((c) => (
              <li key={c.id} className="flex flex-wrap gap-x-3 px-4 py-2 text-sm">
                <span>
                  {c.action === "set"
                    ? `Sent (${BUSINESS_TYPES.find((t) => t.value === c.fields.type)?.label ?? "business"}, ${c.fields.where === "all" ? "every page" : "home page"})`
                    : "Removed"}
                </span>
                <span className="text-muted-foreground">
                  {c.actor ?? "Someone"} · {formatRelative(c.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
