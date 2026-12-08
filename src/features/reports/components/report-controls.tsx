"use client"

import { useTransition } from "react"
import { toast } from "sonner"

import { CircleCheck, Eye, EyeOff, FileText, RefreshCw, Undo2 } from "@/components/icons"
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
import { approveReport, reopenReport, requestReport, setSectionHidden } from "../actions"
import type { SectionKey } from "../types"

/** Make report (no report yet) or Refresh data (a draft): gathers the month again. */
export function MakeReportButton({
  clientId,
  month,
  refresh = false,
  variant = "default",
}: {
  clientId: string
  month: string
  refresh?: boolean
  variant?: "default" | "outline"
}) {
  const [pending, startTransition] = useTransition()
  const Icon = refresh ? RefreshCw : FileText
  return (
    <Button
      variant={variant}
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const r = await requestReport({ clientId, month })
          if (!r.ok) return void toast.error(r.error)
          toast.success(refresh ? "Refreshing the numbers. This takes about a minute." : "Making the report. This takes about a minute.")
        })
      }
    >
      <Icon className={pending && refresh ? "animate-spin" : undefined} />
      {refresh ? (pending ? "Refreshing…" : "Refresh data") : pending ? "Starting…" : "Make report"}
    </Button>
  )
}

/** Hide from report / Show in report, per section (draft only). */
export function HideSectionButton({ id, section, hidden }: { id: string; section: SectionKey; hidden: boolean }) {
  const [pending, startTransition] = useTransition()
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const r = await setSectionHidden({ id, section, hidden: !hidden })
          if (!r.ok) toast.error(r.error)
        })
      }
    >
      {hidden ? <Eye /> : <EyeOff />}
      {hidden ? "Show in report" : "Hide from report"}
    </Button>
  )
}

/** Approve (draft only): the text and numbers are final, the PDF loses its DRAFT mark. */
export function ApproveButton({ id }: { id: string }) {
  const [pending, startTransition] = useTransition()
  return (
    <Button
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const r = await approveReport(id)
          if (!r.ok) return void toast.error(r.error)
          toast.success("Approved. It's ready to send.")
        })
      }
    >
      <CircleCheck />
      {pending ? "Approving…" : "Approve"}
    </Button>
  )
}

/** Reopen (approved or sent): back to a draft. A sent report's client link stops working. */
export function ReopenButton({ id, sent }: { id: string; sent: boolean }) {
  const [pending, startTransition] = useTransition()
  const reopen = () =>
    startTransition(async () => {
      const r = await reopenReport(id)
      if (!r.ok) return void toast.error(r.error)
      toast.success("Reopened as a draft.")
    })
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="outline" disabled={pending}>
          <Undo2 />
          {pending ? "Reopening…" : "Reopen"}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Reopen the report?</AlertDialogTitle>
          <AlertDialogDescription>
            It goes back to a draft so you can change it, then it needs approving again.
            {sent
              ? " The link the client already has stops working. Sending it again gives them a new one."
              : ""}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep it</AlertDialogCancel>
          <AlertDialogAction onClick={reopen}>Reopen</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
