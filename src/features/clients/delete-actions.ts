"use server"

import { refresh } from "next/cache"
import { after } from "next/server"

import { cancelPost, unpublishArticle } from "@/features/content/actions"
import type { ActionResult } from "@/features/tasks/schemas"
import { PermissionError, requirePermission } from "@/lib/auth"
import { createSupabaseAdminClient, hasSupabaseSecretKey } from "@/lib/supabase/admin"
import { createSupabaseServerClient } from "@/lib/supabase/server"

import { purgeDueClients } from "./purge"

/**
 * Delete client (admins), Restore, and the summary the dialog shows.
 * docs/plans/client-delete.md. The database checks the role, the typed name and running work
 * again: these actions only add the outside calls (Zernio cancellations, the purge).
 */

export type DeletePreview = {
  name: string
  deleteAfter: string | null
  counts: Record<
    | "keywords"
    | "rankChecks"
    | "aiRuns"
    | "backlinks"
    | "articles"
    | "posts"
    | "reviews"
    | "reports"
    | "requests"
    | "workItems"
    | "files"
    | "tasksOnlyHere"
    | "tasksShared",
    number
  >
  running: string[]
  scheduled: { posts: number; articles: number; reviewRequests: number }
  outside: {
    zernio: boolean
    zernioAccounts: number
    wpSites: string[]
    gitRepos: string[]
    zernioArticles: number
  }
}

export type DeleteOutcome = {
  deleteAfter: string
  now: boolean
  /** Scheduled posts and articles that couldn't be cancelled (the team checks them by hand). */
  notCancelled: string[]
}

const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v)

async function admin(): Promise<{ error: string } | null> {
  try {
    await requirePermission("clients.delete")
    return null
  } catch (error) {
    if (error instanceof PermissionError) return { error: "Only admins can delete clients." }
    throw error
  }
}

export async function loadDeletePreview(clientId: string): Promise<ActionResult<DeletePreview>> {
  const denied = await admin()
  if (denied) return { ok: false, error: denied.error }
  if (!isUuid(clientId)) return { ok: false, error: "Unknown client." }
  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase.rpc("client_delete_preview", { p_client_id: clientId })
  if (error) return { ok: false, error: error.message }
  return { ok: true, data: data as unknown as DeletePreview }
}

export async function requestClientDelete(input: {
  clientId: string
  name: string
  now: boolean
}): Promise<ActionResult<DeleteOutcome>> {
  const denied = await admin()
  if (denied) return { ok: false, error: denied.error }
  if (!isUuid(input.clientId)) return { ok: false, error: "Unknown client." }
  if (typeof input.name !== "string" || input.name.length > 300) return { ok: false, error: "Type the client's name to confirm." }
  if (!hasSupabaseSecretKey()) return { ok: false, error: "Add SUPABASE_SECRET_KEY first." }
  const now = input.now === true

  const supabase = await createSupabaseServerClient()
  // Scheduled content, read before the request (afterwards the stage is Churned, nothing else changes).
  const [posts, articles] = await Promise.all([
    supabase.from("content_posts").select("id, title").eq("client_id", input.clientId).eq("status", "scheduled"),
    supabase.from("content_articles").select("id, title").eq("client_id", input.clientId).eq("status", "scheduled"),
  ])

  const { data, error } = await supabase.rpc("request_client_delete", {
    p_client_id: input.clientId,
    p_name: input.name,
    p_now: now,
  })
  if (error) return { ok: false, error: error.message }
  const result = data as unknown as { id: string; deleteAfter: string }

  // Nothing may publish during the 7 days: cancel scheduled posts, unschedule articles
  // (Zernio WordPress articles go back to WordPress drafts).
  const notCancelled: string[] = []
  const cancelled: { posts: string[]; articles: string[] } = { posts: [], articles: [] }
  for (const p of posts.data ?? []) {
    const r = await cancelPost(p.id)
    if (r.ok) cancelled.posts.push(p.id)
    else notCancelled.push(`Post “${p.title || "Untitled"}”: ${r.error}`)
  }
  for (const a of articles.data ?? []) {
    const r = await unpublishArticle(a.id, { force: true })
    if (r.ok) cancelled.articles.push(a.id)
    else notCancelled.push(`Article “${a.title || "Untitled"}”: ${r.error}`)
  }
  const db = createSupabaseAdminClient()
  await db
    .from("deleted_clients")
    .update({ cancelled: { ...cancelled, failed: notCancelled } })
    .eq("id", result.id)

  if (now) {
    after(async () => {
      try {
        await purgeDueClients(db, { id: result.id })
      } catch (e) {
        console.error("[client-delete] delete now failed", e)
      }
    })
  }
  refresh()
  return { ok: true, data: { deleteAfter: result.deleteAfter, now, notCancelled } }
}

export async function restoreClient(clientId: string): Promise<ActionResult> {
  const denied = await admin()
  if (denied) return { ok: false, error: "Only admins can restore clients." }
  if (!isUuid(clientId)) return { ok: false, error: "Unknown client." }
  const supabase = await createSupabaseServerClient()
  const { error } = await supabase.rpc("restore_client", { p_client_id: clientId })
  if (error) return { ok: false, error: error.message }
  refresh()
  return { ok: true }
}
