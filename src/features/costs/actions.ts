"use server"

import { refresh } from "next/cache"
import { z } from "zod"

import { PermissionError, requirePermission } from "@/lib/auth"
import { createSupabaseAdminClient, hasSupabaseSecretKey } from "@/lib/supabase/admin"
import { createSupabaseServerClient } from "@/lib/supabase/server"

import { fixedCostSchema, type CostActionResult, type FixedCostInput } from "./schemas"
import { readZernioCosts } from "./zernio"

async function asAdmin(): Promise<{ error: string } | null> {
  try {
    await requirePermission("costs.view")
    return null
  } catch (error) {
    if (error instanceof PermissionError) return { error: error.message }
    throw error
  }
}

/** Reads Zernio's bill now (free read-outs; normally done once a day by the hourly job). */
export async function refreshZernioCostsAction(): Promise<CostActionResult> {
  const denied = await asAdmin()
  if (denied) return { ok: false, ...denied }
  if (!hasSupabaseSecretKey()) return { ok: false, error: "This needs SUPABASE_SECRET_KEY on the server." }

  const result = await readZernioCosts(createSupabaseAdminClient(), { force: true })
  refresh()
  if (result.ok) return { ok: true, message: "Zernio costs updated." }
  if ("skipped" in result) return { ok: false, error: `Not read: ${result.skipped}.` }
  return { ok: false, error: `Zernio didn't answer: ${result.error}` }
}

export async function saveFixedCostAction(input: FixedCostInput): Promise<CostActionResult> {
  const denied = await asAdmin()
  if (denied) return { ok: false, ...denied }

  const parsed = fixedCostSchema.safeParse(input)
  if (!parsed.success) {
    const fields: Record<string, string> = {}
    for (const issue of parsed.error.issues) fields[String(issue.path[0] ?? "form")] ??= issue.message
    return { ok: false, error: "Check the highlighted fields.", fields }
  }
  const v = parsed.data
  const row = {
    name: v.name,
    amount_usd: v.amount,
    starts_month: v.startsMonth,
    ends_month: v.endsMonth,
    split: v.split,
    note: v.note,
    updated_at: new Date().toISOString(),
  }

  const supabase = await createSupabaseServerClient()
  const { error } = v.id
    ? await supabase.from("fixed_costs").update(row).eq("id", v.id)
    : await supabase.from("fixed_costs").insert(row)
  if (error) return { ok: false, error: "Couldn't save the bill. Try again." }
  refresh()
  return { ok: true, message: v.id ? "Bill updated." : "Bill added." }
}

export async function deleteFixedCostAction(id: string): Promise<CostActionResult> {
  const denied = await asAdmin()
  if (denied) return { ok: false, ...denied }
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "That bill wasn't found." }

  const supabase = await createSupabaseServerClient()
  const { error } = await supabase.from("fixed_costs").delete().eq("id", id)
  if (error) return { ok: false, error: "Couldn't remove the bill. Try again." }
  refresh()
  return { ok: true, message: "Bill removed." }
}
