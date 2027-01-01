"use server"

import { refresh } from "next/cache"
import { after } from "next/server"

import type { Db } from "@/features/connections/sync"
import type { ActionResult } from "@/features/tasks/schemas"
import { ClaudeError } from "@/lib/ai/claude"
import { PermissionError, requirePermission, type CurrentMember } from "@/lib/auth"
import { hasZernioApiKey, reviewLinkBase } from "@/lib/env.server"
import { requestOrigin } from "@/lib/origin"
import type { Permission } from "@/lib/roles"
import type { Json } from "@/lib/supabase/database.types"
import { createSupabaseAdminClient, hasSupabaseSecretKey } from "@/lib/supabase/admin"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { getReview, type ReviewRow } from "@/lib/zernio/reviews"
import { autoDraft, draftBlocked, draftContext, writeDraft } from "./ai"
import { removeReply, ReplyChangedError, sendReply, type Claim } from "./reply"
import {
  replySchema,
  requestsSchema,
  settingsSchema,
  type RequestsInput,
  type SettingsInput,
} from "./schemas"
import { reviewPageUrl, runReviewQueue } from "./send"
import { reviewsProblem, syncClientReviews } from "./sync"
import { normalizeEmail, normalizePhone } from "./templates"

/**
 * Reviews page actions (docs/plans/reviews/01-overview.md). Every write goes through a
 * security-definer RPC that checks the member's role and client again; Zernio and the senders
 * run with the service client only after that check passed.
 */

type Guard = { member: CurrentMember } | { error: string }

async function guard(permission: Permission): Promise<Guard> {
  try {
    return { member: await requirePermission(permission) }
  } catch (error) {
    if (error instanceof PermissionError) return { error: error.message }
    throw error
  }
}

const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v)

/** Messages the database raises on purpose are written for people; others get the fallback. */
function dbError(error: { code?: string; message?: string } | null, fallback: string) {
  if (["P0001", "P0002", "42501", "22023", "55P03"].includes(error?.code ?? "") && error?.message)
    return error.message
  return fallback
}

const NO_SERVICE = "The server isn't fully set up (SUPABASE_SECRET_KEY). An admin can add it."
const NO_ZERNIO = "Zernio isn't set up yet. An admin needs to add ZERNIO_API_KEY."

function fieldErrors(issues: { path: PropertyKey[]; message: string }[]) {
  const out: Record<string, string> = {}
  for (const issue of issues) out[String(issue.path[0] ?? "form")] ??= issue.message
  return out
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export async function saveReviewSettings(
  clientId: string,
  input: SettingsInput,
): Promise<ActionResult> {
  const g = await guard("reviews.settings")
  if ("error" in g) return { ok: false, error: g.error }
  if (!isUuid(clientId)) return { ok: false, error: "Unknown client." }
  const parsed = settingsSchema.safeParse(input)
  if (!parsed.success)
    return {
      ok: false,
      error: "Check the fields marked in red.",
      fieldErrors: fieldErrors(parsed.error.issues),
    }

  const db = await createSupabaseServerClient()
  const { error } = await db.rpc("save_review_settings", {
    p_client_id: clientId,
    p: parsed.data as unknown as Json,
  })
  if (error) return { ok: false, error: dbError(error, "Couldn't save the settings. Try again.") }
  refresh()
  return { ok: true }
}

/** Turns the intake link on (a new link each time) or off. */
export async function setReviewIntake(
  clientId: string,
  on: boolean,
): Promise<ActionResult<{ token: string | null }>> {
  const g = await guard("reviews.settings")
  if ("error" in g) return { ok: false, error: g.error }
  if (!isUuid(clientId)) return { ok: false, error: "Unknown client." }
  const db = await createSupabaseServerClient()
  const { data, error } = await db.rpc("set_review_intake", { p_client_id: clientId, p_on: on })
  if (error)
    return { ok: false, error: dbError(error, "Couldn't change the intake link. Try again.") }
  refresh()
  return { ok: true, data: { token: (data as string | null) ?? null } }
}

// ---------------------------------------------------------------------------
// Requests
// ---------------------------------------------------------------------------

export type CreateResult = {
  created: number
  skipped: { row: number; name: string; reason: string }[]
  /** Link-only requests: the links to share by hand. */
  links: { name: string; url: string }[]
}

export async function createReviewRequests(
  clientId: string,
  input: RequestsInput,
): Promise<ActionResult<CreateResult>> {
  const g = await guard("reviews.request")
  if ("error" in g) return { ok: false, error: g.error }
  if (!isUuid(clientId)) return { ok: false, error: "Unknown client." }
  const parsed = requestsSchema.safeParse(input)
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the customers." }

  const db = await createSupabaseServerClient()
  const { data: client } = await db
    .from("clients")
    .select("country_code")
    .eq("id", clientId)
    .maybeSingle()
  if (!client) return { ok: false, error: "Unknown client." }

  // Normalise here too (the CSV preview does it in the browser); bad values go through so the
  // database names the row and the reason.
  const rows = parsed.data.rows.map((r) => ({
    name: r.name,
    email: r.email ? (normalizeEmail(r.email) ?? r.email) : null,
    phone: r.phone ? (normalizePhone(r.phone, client.country_code) ?? r.phone) : null,
    note: r.note || null,
  }))
  const channels = [...new Set(parsed.data.channels)]
  const linkBase = reviewLinkBase(await requestOrigin())

  const { data, error } = await db.rpc("create_review_requests", {
    p_client_id: clientId,
    p_rows: rows as unknown as Json,
    p_channels: channels,
    p_source: parsed.data.source,
    p_link_base: linkBase,
    p_consent: parsed.data.consent,
  })
  if (error) return { ok: false, error: dbError(error, "Couldn't add the requests. Try again.") }
  const out = (data ?? {}) as {
    created?: number
    ids?: string[]
    skipped?: CreateResult["skipped"]
  }
  const ids = out.ids ?? []

  let links: CreateResult["links"] = []
  if (channels.length === 0 && ids.length) {
    const { data: made } = await db
      .from("review_requests")
      .select("customer_name, token, link_base")
      .in("id", ids.slice(0, 50))
    links = (made ?? []).map((r) => ({
      name: r.customer_name,
      url: reviewPageUrl(r.link_base, r.token),
    }))
  } else if (ids.length && hasSupabaseSecretKey()) {
    // Send right away (quiet hours and missing senders are handled per request).
    const admin = createSupabaseAdminClient() as unknown as Db
    after(async () => {
      try {
        await runReviewQueue(admin, { budgetMs: 50_000, ids, reminders: false })
      } catch (e) {
        console.error("[reviews] immediate send failed", e)
      }
    })
  }
  refresh()
  return { ok: true, data: { created: out.created ?? 0, skipped: out.skipped ?? [], links } }
}

export async function cancelReviewRequest(id: string): Promise<ActionResult> {
  const g = await guard("reviews.request")
  if ("error" in g) return { ok: false, error: g.error }
  if (!isUuid(id)) return { ok: false, error: "Unknown request." }
  const db = await createSupabaseServerClient()
  const { error } = await db.rpc("cancel_review_request", { p_id: id })
  if (error) return { ok: false, error: dbError(error, "Couldn't cancel the request. Try again.") }
  refresh()
  return { ok: true }
}

export async function retryReviewRequest(id: string): Promise<ActionResult> {
  const g = await guard("reviews.request")
  if ("error" in g) return { ok: false, error: g.error }
  if (!isUuid(id)) return { ok: false, error: "Unknown request." }
  const db = await createSupabaseServerClient()
  const { error } = await db.rpc("retry_review_request", { p_id: id })
  if (error) return { ok: false, error: dbError(error, "Couldn't send it again. Try again.") }
  if (hasSupabaseSecretKey()) {
    const admin = createSupabaseAdminClient() as unknown as Db
    after(async () => {
      try {
        await runReviewQueue(admin, { budgetMs: 30_000, ids: [id], reminders: false })
      } catch (e) {
        console.error("[reviews] retry send failed", e)
      }
    })
  }
  refresh()
  return { ok: true }
}

export async function handleReviewFeedback(
  id: string,
  handled: boolean,
  note: string,
): Promise<ActionResult> {
  const g = await guard("reviews.request")
  if ("error" in g) return { ok: false, error: g.error }
  if (!isUuid(id)) return { ok: false, error: "Unknown feedback." }
  const db = await createSupabaseServerClient()
  const { error } = await db.rpc("handle_review_feedback", {
    p_id: id,
    p_handled: handled,
    p_note: note.trim().slice(0, 500),
  })
  if (error) return { ok: false, error: dbError(error, "Couldn't save that. Try again.") }
  refresh()
  return { ok: true }
}

// ---------------------------------------------------------------------------
// Replies
// ---------------------------------------------------------------------------

export async function saveReviewDraft(reviewId: string, text: string): Promise<ActionResult> {
  const g = await guard("reviews.reply")
  if ("error" in g) return { ok: false, error: g.error }
  if (!isUuid(reviewId)) return { ok: false, error: "Unknown review." }
  const db = await createSupabaseServerClient()
  const { error } = await db.rpc("save_review_draft", {
    p_review_id: reviewId,
    p_text: text.slice(0, 4000),
    p_source: "team",
  })
  if (error) return { ok: false, error: dbError(error, "Couldn't save the draft. Try again.") }
  refresh()
  return { ok: true }
}

/** One Claude Sonnet draft for a review, saved as the review's draft. */
export async function draftReviewReply(reviewId: string): Promise<ActionResult<{ text: string }>> {
  const g = await guard("reviews.reply")
  if ("error" in g) return { ok: false, error: g.error }
  if (!isUuid(reviewId)) return { ok: false, error: "Unknown review." }
  if (!hasSupabaseSecretKey()) return { ok: false, error: NO_SERVICE }

  const db = await createSupabaseServerClient()
  const { data: review } = await db
    .from("reviews")
    .select("id, client_id, platform, rating, reviewer_name, body, deleted_at")
    .eq("id", reviewId)
    .maybeSingle()
  if (!review) return { ok: false, error: "Review not found." }
  if (review.deleted_at) return { ok: false, error: "This review was removed from the platform." }

  const admin = createSupabaseAdminClient() as unknown as Db
  const blocked = await draftBlocked(admin)
  if (blocked) return { ok: false, error: blocked }
  let text: string
  try {
    const ctx = await draftContext(admin, review.client_id)
    text = await writeDraft(
      admin,
      {
        id: review.id,
        clientId: review.client_id,
        platform: review.platform,
        rating: review.rating,
        reviewerName: review.reviewer_name,
        body: review.body,
      },
      ctx,
    )
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof ClaudeError ? error.message : "Claude couldn't write a draft. Try again.",
    }
  }
  const { error } = await db.rpc("save_review_draft", {
    p_review_id: reviewId,
    p_text: text,
    p_source: "ai",
  })
  if (error) return { ok: false, error: dbError(error, "Couldn't save the draft. Try again.") }
  refresh()
  return { ok: true, data: { text } }
}

/** Claims the review, runs the Zernio call, mirrors the result and records who did it. */
async function withClaim(
  member: CurrentMember,
  reviewId: string,
  action: "replied" | "deleted",
  call: (claim: Claim) => Promise<ReviewRow | null>,
): Promise<ActionResult> {
  if (!hasZernioApiKey()) return { ok: false, error: NO_ZERNIO }
  if (!hasSupabaseSecretKey()) return { ok: false, error: NO_SERVICE }
  const db = await createSupabaseServerClient()
  const { data, error } = await db.rpc("review_claim_reply", { p_review_id: reviewId })
  if (error) return { ok: false, error: dbError(error, "Couldn't start that. Try again.") }
  const claim = data as unknown as Claim
  const admin = createSupabaseAdminClient() as unknown as Db
  const mirror = async (row: ReviewRow) => {
    const { error: storeError } = await admin.rpc("zernio_store_reviews", {
      p_client_id: claim.client_id,
      p_rows: [row] as unknown as Json,
      p_quiet: false,
    })
    if (storeError)
      console.error("[reviews] couldn't mirror the reply", reviewId, storeError.message)
  }

  let row: ReviewRow | null
  try {
    row = await call(claim)
    // Some answers don't carry the review: read it back.
    if (!row || row.has_reply !== (action === "replied"))
      row = (await getReview(claim.zernio_review_id)) ?? row
  } catch (e) {
    const message = reviewsProblem(e)
    // Our page was out of date: show what is really there next to the message.
    if (e instanceof ReplyChangedError) await mirror(e.row)
    await admin.rpc("review_finish_reply", {
      p_review_id: reviewId,
      p_actor: member.id,
      p_action: action,
      p_error: message,
    })
    refresh()
    return { ok: false, error: message }
  }
  if (row) await mirror(row)
  await admin.rpc("review_finish_reply", {
    p_review_id: reviewId,
    p_actor: member.id,
    p_action: action,
    p_error: null as unknown as string,
  })
  refresh()
  return { ok: true }
}

/** Posts the public reply, or changes the one that is there (Google: replaced, Facebook: edited). */
export async function postReviewReply(
  reviewId: string,
  text: string,
  /** The reply on the person's screen that this one changes; null for a first reply. */
  editing: string | null,
): Promise<ActionResult> {
  const g = await guard("reviews.reply")
  if ("error" in g) return { ok: false, error: g.error }
  if (!isUuid(reviewId)) return { ok: false, error: "Unknown review." }
  const parsed = replySchema.safeParse(text)
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Write a reply first." }
  const shown = typeof editing === "string" ? editing : null
  return withClaim(g.member, reviewId, "replied", (c) => sendReply(c, parsed.data, shown))
}

/** Removes our public reply from Google (the review itself stays). Facebook has no way to. */
export async function removeReviewReply(reviewId: string): Promise<ActionResult> {
  const g = await guard("reviews.reply")
  if ("error" in g) return { ok: false, error: g.error }
  if (!isUuid(reviewId)) return { ok: false, error: "Unknown review." }
  return withClaim(g.member, reviewId, "deleted", removeReply)
}

/** Reads the client's reviews from Zernio now; new ones get drafts after the page is sent. */
export async function syncReviewsNow(
  clientId: string,
): Promise<
  ActionResult<{ inserted: number; updated: number; accounts: number; problem: string | null }>
> {
  const g = await guard("reviews.reply")
  if ("error" in g) return { ok: false, error: g.error }
  if (!isUuid(clientId)) return { ok: false, error: "Unknown client." }
  if (!hasZernioApiKey()) return { ok: false, error: NO_ZERNIO }
  if (!hasSupabaseSecretKey()) return { ok: false, error: NO_SERVICE }
  // The member must see the client (RLS) before the service client does anything.
  const db = await createSupabaseServerClient()
  const { data: client } = await db.from("clients").select("id").eq("id", clientId).maybeSingle()
  if (!client) return { ok: false, error: "Unknown client." }

  const admin = createSupabaseAdminClient() as unknown as Db
  try {
    const result = await syncClientReviews(admin, clientId)
    if (result.fresh.length) {
      after(async () => {
        try {
          await autoDraft(admin, clientId, result.fresh)
        } catch (e) {
          console.error("[reviews] auto-draft after sync failed", e)
        }
      })
    }
    refresh()
    if (!result.accounts)
      return {
        ok: false,
        error: "Connect the client's Google Business Profile or Facebook page first (Connections).",
      }
    return {
      ok: true,
      data: {
        inserted: result.inserted,
        updated: result.updated,
        accounts: result.accounts,
        problem: result.problem ?? null,
      },
    }
  } catch (e) {
    refresh()
    return { ok: false, error: reviewsProblem(e) }
  }
}
