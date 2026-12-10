"use server"

import { refresh } from "next/cache"

import type { ActionResult } from "@/features/tasks/schemas"
import { createSupabasePublicClient } from "@/lib/supabase/public"

/**
 * The client's answer to content sent for approval. No session: the database function checks
 * the private link's token, that the item is this client's and that it is still waiting.
 */
export async function decideOnContent(input: {
  token: string
  kind: "post" | "article"
  id: string
  decision: "approved" | "changes_requested"
  note: string | null
  name: string | null
}): Promise<ActionResult> {
  const ok =
    typeof input.token === "string" &&
    input.token.length >= 32 &&
    input.token.length <= 200 &&
    (input.kind === "post" || input.kind === "article") &&
    /^[0-9a-f-]{36}$/i.test(String(input.id)) &&
    (input.decision === "approved" || input.decision === "changes_requested")
  if (!ok) return { ok: false, error: "Something is missing. Reload the page and try again." }
  const { error } = await createSupabasePublicClient().rpc("portal_content_decide", {
    p_token: input.token,
    p_kind: input.kind,
    p_id: input.id,
    p_decision: input.decision,
    p_note: (input.note ?? "").slice(0, 2000),
    p_name: (input.name ?? "").slice(0, 80),
  })
  if (error) {
    // Our portal functions raise plain sentences for the client; pass those through.
    const plain = (error.code === "P0001" || error.code === "42501") && error.message
    return { ok: false, error: plain || "Something went wrong on our side. Try again in a minute." }
  }
  refresh()
  return { ok: true }
}
