import "server-only"

import { agencyMonth } from "@/lib/dates"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { PAGE_SIZE, type FeedbackFilter, type RequestFilter, type ReviewFilter } from "./constants"

/** Everything the Reviews page reads (RLS: the team on clients they can see). */

const nameOf = (m: { full_name: string; email: string } | null | undefined) =>
  m ? m.full_name || m.email.split("@")[0] : null

/** The agency month's first moment (America/Phoenix is UTC-7 all year). */
export function monthStartIso(now: Date = new Date()) {
  return `${agencyMonth(now)}T07:00:00.000Z`
}

export type ReviewSettings = {
  googleReviewUrl: string | null
  facebookReviewUrl: string | null
  senderName: string | null
  replyToEmail: string | null
  emailSubject: string
  emailBody: string
  smsBody: string
  reminderDays: number
  feedbackEmail: string | null
  replyTone: string | null
  replySignoff: string | null
  autoDraft: boolean
  intakeToken: string | null
  syncedAt: string | null
  importedAt: string | null
  syncError: string | null
  /** False until someone saves Settings once. */
  saved: boolean
}

export const DEFAULT_SETTINGS: Omit<ReviewSettings, "saved"> = {
  googleReviewUrl: null,
  facebookReviewUrl: null,
  senderName: null,
  replyToEmail: null,
  emailSubject: "How did we do, {first_name}?",
  emailBody:
    "Hi {first_name},\n\nThank you for choosing {business}. Could you take a minute to tell us how we did? It really helps.\n\n{link}\n\nThank you,\n{business}",
  smsBody: "Hi {first_name}, thanks for choosing {business}! How did we do? {link}",
  reminderDays: 3,
  feedbackEmail: null,
  replyTone: null,
  replySignoff: null,
  autoDraft: true,
  intakeToken: null,
  syncedAt: null,
  importedAt: null,
  syncError: null,
}

export type ReviewAccount = { id: string; platform: string; name: string; status: string }

export type ReviewsBase = {
  settings: ReviewSettings
  business: { name: string; email: string | null; country: string }
  accounts: ReviewAccount[]
  stats: {
    total: number
    average: number | null
    unreplied: number
    low: number
    newThisMonth: number
  }
  requests: {
    target: number
    sentThisMonth: number
    queued: number
    failed: number
    opened: number
    rated: number
    clicked: number
    feedbackOpen: number
  }
}

export async function getReviewsBase(clientId: string): Promise<ReviewsBase> {
  const db = await createSupabaseServerClient()
  const monthStart = monthStartIso()
  const month = agencyMonth()
  const count = (q: PromiseLike<{ count: number | null }>) => q.then((r) => r.count ?? 0)
  const reqs = () =>
    db
      .from("review_requests")
      .select("id", { count: "exact", head: true })
      .eq("client_id", clientId)

  const [
    settingsRes,
    clientRes,
    profileRes,
    accountsRes,
    ratingsRes,
    unreplied,
    low,
    newThisMonth,
    work,
    queued,
    failed,
    opened,
    rated,
    clicked,
    feedbackOpen,
  ] = await Promise.all([
    db.from("review_settings").select("*").eq("client_id", clientId).maybeSingle(),
    db
      .from("clients")
      .select("name, country_code, review_requests_target")
      .eq("id", clientId)
      .single(),
    db
      .from("client_business_profiles")
      .select("business_name, public_email, contact_email")
      .eq("client_id", clientId)
      .maybeSingle(),
    db
      .from("social_accounts")
      .select("id, platform, display_name, username, location_name, status")
      .eq("client_id", clientId)
      .in("platform", ["googlebusiness", "facebook"])
      .neq("status", "removed"),
    db
      .from("reviews")
      .select("rating")
      .eq("client_id", clientId)
      .is("deleted_at", null)
      .not("rating", "is", null)
      .limit(10000),
    count(
      db
        .from("reviews")
        .select("id", { count: "exact", head: true })
        .eq("client_id", clientId)
        .is("deleted_at", null)
        .eq("has_reply", false),
    ),
    count(
      db
        .from("reviews")
        .select("id", { count: "exact", head: true })
        .eq("client_id", clientId)
        .is("deleted_at", null)
        .lte("rating", 3),
    ),
    count(
      db
        .from("reviews")
        .select("id", { count: "exact", head: true })
        .eq("client_id", clientId)
        .is("deleted_at", null)
        .gte("posted_at", monthStart),
    ),
    db
      .from("work_items")
      .select("quantity")
      .eq("client_id", clientId)
      .eq("kind", "review_requests")
      .eq("month", month),
    count(reqs().eq("status", "queued")),
    count(reqs().eq("status", "failed")),
    count(reqs().gte("sent_at", monthStart).not("opened_at", "is", null)),
    count(reqs().gte("sent_at", monthStart).not("rating", "is", null)),
    count(
      reqs()
        .gte("sent_at", monthStart)
        .or("google_clicked_at.not.is.null,facebook_clicked_at.not.is.null"),
    ),
    count(reqs().not("feedback_at", "is", null).is("feedback_handled_at", null)),
  ])

  const s = settingsRes.data
  const ratings = (ratingsRes.data ?? []).map((r) => r.rating as number)
  const total = await count(
    db
      .from("reviews")
      .select("id", { count: "exact", head: true })
      .eq("client_id", clientId)
      .is("deleted_at", null),
  )
  return {
    settings: s
      ? {
          googleReviewUrl: s.google_review_url,
          facebookReviewUrl: s.facebook_review_url,
          senderName: s.sender_name,
          replyToEmail: s.reply_to_email,
          emailSubject: s.email_subject,
          emailBody: s.email_body,
          smsBody: s.sms_body,
          reminderDays: s.reminder_days,
          feedbackEmail: s.feedback_email,
          replyTone: s.reply_tone,
          replySignoff: s.reply_signoff,
          autoDraft: s.auto_draft,
          intakeToken: s.intake_token,
          syncedAt: s.reviews_synced_at,
          importedAt: s.reviews_imported_at,
          syncError: s.sync_error,
          saved: true,
        }
      : { ...DEFAULT_SETTINGS, saved: false },
    business: {
      name: profileRes.data?.business_name?.trim() || clientRes.data?.name || "",
      email: profileRes.data?.public_email ?? profileRes.data?.contact_email ?? null,
      country: clientRes.data?.country_code ?? "US",
    },
    accounts: (accountsRes.data ?? []).map((a) => ({
      id: a.id,
      platform: a.platform,
      name:
        a.location_name ||
        a.display_name ||
        a.username ||
        (a.platform === "facebook" ? "Facebook page" : "Google Business Profile"),
      status: a.status,
    })),
    stats: {
      total,
      average: ratings.length ? ratings.reduce((a, b) => a + b, 0) / ratings.length : null,
      unreplied,
      low,
      newThisMonth,
    },
    requests: {
      target: clientRes.data?.review_requests_target ?? 0,
      sentThisMonth: (work.data ?? []).reduce((a, w) => a + w.quantity, 0),
      queued,
      failed,
      opened,
      rated,
      clicked,
      feedbackOpen,
    },
  }
}

export type ReviewItem = {
  id: string
  platform: string
  rating: number | null
  recommendation: boolean | null
  reviewerName: string | null
  reviewerPhotoUrl: string | null
  anonymous: boolean
  body: string | null
  photos: string[]
  postedAt: string
  editedAt: string | null
  hasReply: boolean
  replyText: string | null
  replyAt: string | null
  repliedBy: string | null
  draftText: string | null
  draftSource: "ai" | "team" | null
  draftBy: string | null
  posting: boolean
  replyError: string | null
  deleted: boolean
}

export async function getReviews(
  clientId: string,
  filter: ReviewFilter,
  limit = PAGE_SIZE,
): Promise<{ items: ReviewItem[]; more: boolean }> {
  const db = await createSupabaseServerClient()
  let q = db
    .from("reviews")
    .select(
      "id, platform, rating, recommendation, reviewer_name, reviewer_photo_url, anonymous, body, photos, posted_at, edited_at, has_reply, reply_text, reply_at, draft_text, draft_source, posting_at, reply_error, deleted_at, replied:team_members!reviews_replied_by_fkey(full_name, email), drafter:team_members!reviews_draft_by_fkey(full_name, email)",
    )
    .eq("client_id", clientId)
    .order("posted_at", { ascending: false })
    .limit(limit + 1)
  if (filter === "unreplied") q = q.eq("has_reply", false).is("deleted_at", null)
  else if (filter === "low") q = q.lte("rating", 3).is("deleted_at", null)
  else if (filter === "month") q = q.gte("posted_at", monthStartIso()).is("deleted_at", null)
  const { data, error } = await q
  if (error) throw new Error(`Couldn't load the reviews: ${error.message}`)
  const rows = data ?? []
  const now = Date.now()
  return {
    more: rows.length > limit,
    items: rows.slice(0, limit).map((r) => ({
      id: r.id,
      platform: r.platform,
      rating: r.rating,
      recommendation: r.recommendation,
      reviewerName: r.reviewer_name,
      reviewerPhotoUrl: r.reviewer_photo_url,
      anonymous: r.anonymous,
      body: r.body,
      photos: r.photos,
      postedAt: r.posted_at,
      editedAt: r.edited_at,
      hasReply: r.has_reply,
      replyText: r.reply_text,
      replyAt: r.reply_at,
      repliedBy: nameOf(r.replied),
      draftText: r.draft_text,
      draftSource: (r.draft_source as "ai" | "team" | null) ?? null,
      draftBy: nameOf(r.drafter),
      posting: Boolean(r.posting_at && now - Date.parse(r.posting_at) < 120_000),
      replyError: r.reply_error,
      deleted: Boolean(r.deleted_at),
    })),
  }
}

export type RequestItem = {
  id: string
  customerName: string
  email: string | null
  phone: string | null
  jobNote: string | null
  channels: string[]
  source: string
  status: string
  token: string
  linkBase: string
  sendAfter: string
  sentAt: string | null
  reminderSentAt: string | null
  openedAt: string | null
  rating: number | null
  googleClickedAt: string | null
  facebookClickedAt: string | null
  feedbackAt: string | null
  stoppedAt: string | null
  lastError: string | null
  createdAt: string
  createdBy: string | null
}

export async function getRequests(
  clientId: string,
  filter: RequestFilter,
  limit = PAGE_SIZE,
): Promise<{ items: RequestItem[]; more: boolean }> {
  const db = await createSupabaseServerClient()
  let q = db
    .from("review_requests")
    .select(
      "id, customer_name, email, phone, job_note, channels, source, status, token, link_base, send_after, sent_at, reminder_sent_at, opened_at, rating, google_clicked_at, facebook_clicked_at, feedback_at, stopped_at, last_error, created_at, creator:team_members!review_requests_created_by_fkey(full_name, email)",
    )
    .eq("client_id", clientId)
    .order("created_at", { ascending: false })
    .limit(limit + 1)
  if (filter === "opened") q = q.not("opened_at", "is", null)
  else if (filter === "rated") q = q.not("rating", "is", null)
  else if (filter === "google")
    q = q.or("google_clicked_at.not.is.null,facebook_clicked_at.not.is.null")
  else if (filter === "failed") q = q.eq("status", "failed")
  const { data, error } = await q
  if (error) throw new Error(`Couldn't load the requests: ${error.message}`)
  const rows = data ?? []
  return {
    more: rows.length > limit,
    items: rows.slice(0, limit).map((r) => ({
      id: r.id,
      customerName: r.customer_name,
      email: r.email,
      phone: r.phone,
      jobNote: r.job_note,
      channels: r.channels,
      source: r.source,
      status: r.status,
      token: r.token,
      linkBase: r.link_base,
      sendAfter: r.send_after,
      sentAt: r.sent_at,
      reminderSentAt: r.reminder_sent_at,
      openedAt: r.opened_at,
      rating: r.rating,
      googleClickedAt: r.google_clicked_at,
      facebookClickedAt: r.facebook_clicked_at,
      feedbackAt: r.feedback_at,
      stoppedAt: r.stopped_at,
      lastError: r.last_error,
      createdAt: r.created_at,
      createdBy: nameOf(r.creator),
    })),
  }
}

export type FeedbackItem = {
  id: string
  customerName: string
  email: string | null
  phone: string | null
  jobNote: string | null
  rating: number | null
  feedback: string
  contactOk: boolean
  feedbackAt: string
  handledAt: string | null
  handledBy: string | null
  note: string | null
  clickedGoogle: boolean
}

export async function getFeedback(
  clientId: string,
  filter: FeedbackFilter,
): Promise<FeedbackItem[]> {
  const db = await createSupabaseServerClient()
  let q = db
    .from("review_requests")
    .select(
      "id, customer_name, email, phone, job_note, rating, feedback, contact_ok, feedback_at, feedback_handled_at, feedback_note, google_clicked_at, facebook_clicked_at, handler:team_members!review_requests_feedback_handled_by_fkey(full_name, email)",
    )
    .eq("client_id", clientId)
    .not("feedback_at", "is", null)
    .order("feedback_at", { ascending: false })
    .limit(200)
  if (filter === "open") q = q.is("feedback_handled_at", null)
  else if (filter === "handled") q = q.not("feedback_handled_at", "is", null)
  const { data, error } = await q
  if (error) throw new Error(`Couldn't load the feedback: ${error.message}`)
  return (data ?? []).map((r) => ({
    id: r.id,
    customerName: r.customer_name,
    email: r.email,
    phone: r.phone,
    jobNote: r.job_note,
    rating: r.rating,
    feedback: r.feedback ?? "",
    contactOk: Boolean(r.contact_ok),
    feedbackAt: r.feedback_at!,
    handledAt: r.feedback_handled_at,
    handledBy: nameOf(r.handler),
    note: r.feedback_note,
    clickedGoogle: Boolean(r.google_clicked_at || r.facebook_clicked_at),
  }))
}
