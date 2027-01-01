"use client"

import { useState, useTransition, type ReactNode } from "react"
import { toast } from "sonner"

import { CircleCheck, FileText, RefreshCw, Sparkles, Undo2 } from "@/components/icons"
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
import { Textarea } from "@/components/ui/textarea"
import type { ActionResult } from "@/features/tasks/schemas"
import {
  approveWeeklyReport,
  makeWeeklyReport,
  reopenWeeklyReport,
  rewriteWeeklyNote,
  saveWeeklyNote,
  switchWeeklyReport,
} from "../actions"

/** Runs an action, then says what happened. */
function useAct() {
  const [pending, start] = useTransition()
  const act = (run: () => Promise<ActionResult>, done: string, then?: () => void) =>
    start(async () => {
      const r = await run()
      if (!r.ok) return void toast.error(r.error)
      toast.success(done)
      then?.()
    })
  return [pending, act] as const
}

function Confirm({ trigger, title, text, keep, go, onGo }: { trigger: ReactNode; title: string; text: string; keep: string; go: string; onGo: () => void }) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{text}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{keep}</AlertDialogCancel>
          <AlertDialogAction onClick={onGo}>{go}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

export function MakeWeeklyButton({ clientId, week, again = false }: { clientId: string; week: string; again?: boolean }) {
  const [pending, act] = useAct()
  const Icon = again ? RefreshCw : FileText
  return (
    <Button
      variant={again ? "outline" : "default"}
      disabled={pending}
      onClick={() => act(() => makeWeeklyReport(clientId, week), again ? "The links are up to date." : "The draft is ready to check.")}
    >
      <Icon className={pending && again ? "animate-spin" : undefined} />
      {again ? "Refresh links" : pending ? "Making…" : "Make report"}
    </Button>
  )
}

export function ApproveWeeklyButton({ id }: { id: string }) {
  const [pending, act] = useAct()
  return (
    <Button disabled={pending} onClick={() => act(() => approveWeeklyReport(id), "Approved. The private link works now, and you can email it.")}>
      <CircleCheck />
      {pending ? "Approving…" : "Approve"}
    </Button>
  )
}

export function ReopenWeeklyButton({ id }: { id: string }) {
  const [pending, act] = useAct()
  return (
    <Confirm
      trigger={
        <Button variant="outline" disabled={pending}>
          <Undo2 />
          {pending ? "Reopening…" : "Reopen"}
        </Button>
      }
      title="Reopen the report?"
      text="It goes back to a draft so you can change it, and the private link stops working. Approving it again makes a new link."
      keep="Keep it"
      go="Reopen"
      onGo={() => act(() => reopenWeeklyReport(id), "Reopened as a draft.")}
    />
  )
}

/** Turns emails to the client on or off; while off, a report only goes to people on the team. */
export function SendingSwitch({ clientId, name, on }: { clientId: string; name: string; on: boolean }) {
  const [pending, act] = useAct()
  if (on)
    return (
      <Button
        variant="ghost"
        size="sm"
        disabled={pending}
        onClick={() => act(() => switchWeeklyReport(clientId, false), "Off. Weekly reports only go to your team now.")}
      >
        Turn off
      </Button>
    )
  return (
    <Confirm
      trigger={
        <Button variant="outline" size="sm" disabled={pending}>
          Turn on
        </Button>
      }
      title={`Allow weekly reports to go to ${name}?`}
      text="From now on a manager can email an approved weekly report to the client. Nothing is sent by itself: each report still needs Approve and Send."
      keep="Keep it off"
      go="Turn on"
      onGo={() => act(() => switchWeeklyReport(clientId, true), "On. You can email this client now.")}
    />
  )
}

/** The note in place: read it, edit it or let Claude write it again. `children` is the read view. */
export function NoteEditor({ id, note, canRewrite, children }: { id: string; note: string | null; canRewrite: boolean; children?: ReactNode }) {
  const [text, setText] = useState<string | null>(null)
  const [saving, save] = useAct()
  const [writing, write] = useAct()
  const rewrite = () => write(() => rewriteWeeklyNote(id), "Claude wrote the note.")

  if (text !== null)
    return (
      <form
        className="flex max-w-[72ch] flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          save(() => saveWeeklyNote({ id, note: text }), "Saved", () => setText(null))
        }}
      >
        <Textarea
          aria-label="What we did and why"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={1500}
          rows={6}
          autoFocus
          placeholder="Two to four sentences: what was done this week, and why it helps the client."
        />
        <div className="flex gap-2">
          <Button type="submit" size="sm" disabled={saving || !text.trim()}>
            {saving ? "Saving…" : "Save"}
          </Button>
          <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={() => setText(null)}>
            Cancel
          </Button>
        </div>
      </form>
    )

  const again = (
    <Button variant="outline" size="sm" disabled={writing} onClick={note ? undefined : rewrite}>
      <Sparkles className={writing ? "animate-pulse" : undefined} />
      {writing ? "Claude is writing…" : note ? "Rewrite with Claude" : "Write with Claude"}
    </Button>
  )
  return (
    <div className="flex flex-col gap-3">
      {children}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" disabled={writing} onClick={() => setText(note ?? "")}>
          {note ? "Edit note" : "Write the note"}
        </Button>
        {canRewrite &&
          (note ? (
            <Confirm
              trigger={again}
              title="Rewrite the note?"
              text="Claude writes it again from this report's links. The current note, including any edits, is replaced."
              keep="Keep the note"
              go="Rewrite"
              onGo={rewrite}
            />
          ) : (
            again
          ))}
      </div>
    </div>
  )
}
