"use server"

import { createSupabasePublicClient } from "@/lib/supabase/public"

/**
 * The customer's review page (/r/<token>): no sign-in, the token is the key, every call goes
 * through a token-checked review_page_* function (anon role). docs/plans/reviews/01-overview.md.
 */

export type ReviewPageData = {
  business: string
  first_name: string
  google: boolean
  facebook: boolean
  rating: number | null
  feedback_sent: boolean
  stopped: boolean
  can_stop: boolean
}

type Result = { ok: true; data: ReviewPageData } | { ok: false; error: string }

const TOKEN = /^[A-Za-z0-9]{22}$/
const GONE = "This link isn't active any more."

function message(error: { code?: string; message?: string }) {
  return ["22023", "54000"].includes(error.code ?? "") && error.message
    ? error.message
    : "Something went wrong. Try again."
}

export async function rateExperience(token: string, rating: number): Promise<Result> {
  if (!TOKEN.test(token)) return { ok: false, error: GONE }
  if (!Number.isInteger(rating) || rating < 1 || rating > 5)
    return { ok: false, error: "Pick 1 to 5 stars." }
  const { data, error } = await createSupabasePublicClient().rpc("review_page_rate", {
    p_token: token,
    p_rating: rating,
  })
  if (error) return { ok: false, error: message(error) }
  return data ? { ok: true, data: data as ReviewPageData } : { ok: false, error: GONE }
}

export async function sendPrivateFeedback(
  token: string,
  text: string,
  contactOk: boolean,
): Promise<Result> {
  if (!TOKEN.test(token)) return { ok: false, error: GONE }
  const { data, error } = await createSupabasePublicClient().rpc("review_page_feedback", {
    p_token: token,
    p_text: String(text).slice(0, 5000),
    p_contact_ok: Boolean(contactOk),
  })
  if (error) return { ok: false, error: message(error) }
  return data ? { ok: true, data: data as ReviewPageData } : { ok: false, error: GONE }
}

export async function stopRequests(token: string): Promise<Result> {
  if (!TOKEN.test(token)) return { ok: false, error: GONE }
  const { data, error } = await createSupabasePublicClient().rpc("review_page_stop", {
    p_token: token,
  })
  if (error) return { ok: false, error: message(error) }
  return data ? { ok: true, data: data as ReviewPageData } : { ok: false, error: GONE }
}
