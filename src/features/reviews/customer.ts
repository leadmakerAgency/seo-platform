import "server-only"

import { createSupabasePublicClient } from "@/lib/supabase/public"
import type { ReviewPageData } from "./page-actions"

/** Reads the customer's page by its token (and marks it opened). Null: not a live link. */
export async function getReviewPage(token: string): Promise<ReviewPageData | null> {
  if (!/^[A-Za-z0-9]{22}$/.test(token)) return null
  const { data, error } = await createSupabasePublicClient().rpc("review_page_get", {
    p_token: token,
  })
  if (error) throw new Error("Couldn't load the page.")
  return (data as ReviewPageData | null) ?? null
}
