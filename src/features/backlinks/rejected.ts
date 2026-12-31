import "server-only"

import type { Db } from "@/lib/dataforseo/client"

type Site = { site_key: string }

/** Sites the team called "Not relevant" for this client in any search, so similar ones aren't suggested again. */
export async function rejectedBefore(db: Db, clientId: string): Promise<string[]> {
  const [{ data: a }, { data: b }, { data: c }] = await Promise.all([
    db
      .from("backlink_opportunities")
      .select("found_title, directory:directories!inner(site_key)")
      .eq("client_id", clientId)
      .eq("status", "rejected")
      .eq("reject_reason", "not_relevant")
      .order("decided_at", { ascending: false })
      .limit(15),
    db
      .from("backlink_post_sites")
      .select("space_name, found_title, directory:directories!inner(site_key)")
      .eq("client_id", clientId)
      .eq("status", "rejected")
      .eq("reject_reason", "not_relevant")
      .order("decided_at", { ascending: false })
      .limit(10),
    db
      .from("ai_link_prospects")
      .select("page_title, directory:directories!inner(site_key)")
      .eq("client_id", clientId)
      .eq("status", "rejected")
      .eq("reject_reason", "not_relevant")
      .order("decided_at", { ascending: false })
      .limit(15),
  ])
  const line = (site: string, title: string | null) => `${site}${title ? ` (${title.replace(/[<>\s]+/g, " ").trim().slice(0, 80)})` : ""}`
  const key = (d: unknown) => (d as Site).site_key
  return [
    ...new Set([
      ...(a ?? []).map((r) => line(key(r.directory), r.found_title)),
      ...(b ?? []).map((r) => line(r.space_name ?? key(r.directory), r.found_title)),
      ...(c ?? []).map((r) => line(key(r.directory), r.page_title)),
    ]),
  ]
}
