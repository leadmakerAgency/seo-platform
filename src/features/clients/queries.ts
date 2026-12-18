import "server-only"

import { cache } from "react"

import { formatLocation } from "@/lib/format"
import { createSupabaseServerClient } from "@/lib/supabase/server"

/** One client by its URL slug, or null if it doesn't exist / isn't visible. */
export const getClientBySlug = cache(async (slug: string) => {
  const supabase = await createSupabaseServerClient()
  const { data } = await supabase
    .from("clients")
    .select("id, slug, name, city, region, country_code, health, stage, delete_after, avatar_path")
    .eq("slug", slug)
    .maybeSingle()
  if (!data) return null
  return { ...data, location: formatLocation(data.city, data.region, data.country_code) }
})

/** The open delete request of a client being deleted (admins only; RLS). */
export const getDeleteRequest = cache(async (clientId: string) => {
  const supabase = await createSupabaseServerClient()
  const { data } = await supabase
    .from("deleted_clients")
    .select("id, status, delete_after, last_error")
    .eq("client_id", clientId)
    .in("status", ["pending", "purging", "failed"])
    .maybeSingle()
  return data ? { ...data, started: startedNow(data) } : null
})

/** The 7 days are up (or Delete now): the purge runs or retries, and Restore is closed. */
function startedNow(r: { status: string; delete_after: string }) {
  return r.status !== "pending" || Date.parse(r.delete_after) <= Date.now()
}

/** Clients marked for deletion, for the admins' list on the Dashboard. */
export async function getClientsBeingDeleted() {
  const supabase = await createSupabaseServerClient()
  const { data } = await supabase
    .from("deleted_clients")
    .select("id, client_id, name, slug, status, delete_after, last_error, requested_at")
    .in("status", ["pending", "purging", "failed"])
    .order("delete_after")
    .limit(50)
  return (data ?? []).map((r) => ({ ...r, started: startedNow(r) }))
}

/** Active team members, for owner pickers. */
export const getTeamMembers = cache(async () => {
  const supabase = await createSupabaseServerClient()
  const { data } = await supabase
    .from("team_members")
    .select("id, full_name, email, role")
    .eq("status", "active")
    .order("full_name")
  return (data ?? []).map((m) => ({
    id: m.id,
    name: m.full_name || m.email.split("@")[0],
    role: m.role,
  }))
})
