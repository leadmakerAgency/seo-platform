"use server"

import { randomUUID } from "node:crypto"
import { refresh } from "next/cache"

import { PermissionError, requirePermission } from "@/lib/auth"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import {
  AVATAR_BUCKET,
  AVATAR_EXT,
  AVATAR_MAX_BYTES,
  isAvatarPath,
  sniffAvatarType,
} from "./avatar"

export type AvatarResult = { ok: true; avatarPath: string | null } | { ok: false; error: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

async function guard(): Promise<string | null> {
  try {
    await requirePermission("clients.update")
    return null
  } catch (error) {
    if (error instanceof PermissionError) return error.message
    throw error
  }
}

/** The client as this person sees it (RLS), or why it can't be changed. */
async function loadClient(clientId: string) {
  const supabase = await createSupabaseServerClient()
  const { data } = await supabase
    .from("clients")
    .select("id, avatar_path, delete_after")
    .eq("id", clientId)
    .maybeSingle()
  if (!data) return { ok: false, supabase, error: "That client doesn't exist or you can't see it." } as const
  if (data.delete_after) return { ok: false, supabase, error: "This client is being deleted." } as const
  return { ok: true, supabase, client: data } as const
}

/**
 * Sets a client's profile picture (admins and managers). The file is checked here: JPG, PNG or
 * WebP by its first bytes (not its name), at most 2 MB. It is stored under a new path in the
 * private client-avatars bucket (storage RLS checks the role again), then the old one is removed.
 */
export async function setClientAvatar(clientId: string, form: FormData): Promise<AvatarResult> {
  const denied = await guard()
  if (denied) return { ok: false, error: denied }
  if (!UUID.test(clientId)) return { ok: false, error: "That client doesn't exist." }

  const file = form.get("file")
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose a picture." }
  if (file.size > AVATAR_MAX_BYTES) return { ok: false, error: "The picture is larger than 2 MB." }
  const bytes = new Uint8Array(await file.arrayBuffer())
  const type = sniffAvatarType(bytes)
  if (!type) return { ok: false, error: "Use a JPG, PNG or WebP picture." }

  const loaded = await loadClient(clientId)
  if (!loaded.ok) return { ok: false, error: loaded.error }
  const { supabase, client } = loaded

  const path = `${clientId}/${randomUUID()}.${AVATAR_EXT[type]}`
  const { error: uploadError } = await supabase.storage
    .from(AVATAR_BUCKET)
    .upload(path, bytes, { contentType: type, upsert: false, cacheControl: "31536000" })
  if (uploadError) {
    console.error("[clients] avatar upload failed", uploadError.message)
    return { ok: false, error: "Couldn't upload the picture. Try again." }
  }

  const { data: saved, error } = await supabase
    .from("clients")
    .update({ avatar_path: path })
    .eq("id", clientId)
    .select("id")
  if (error || !saved?.length) {
    await supabase.storage.from(AVATAR_BUCKET).remove([path])
    if (error) console.error("[clients] avatar save failed", error.message)
    return { ok: false, error: "Couldn't save the picture. Try again." }
  }

  if (isAvatarPath(client.avatar_path, clientId) && client.avatar_path !== path) {
    await supabase.storage.from(AVATAR_BUCKET).remove([client.avatar_path])
  }
  refresh()
  return { ok: true, avatarPath: path }
}

/** Removes a client's profile picture; the initials show again (admins and managers). */
export async function removeClientAvatar(clientId: string): Promise<AvatarResult> {
  const denied = await guard()
  if (denied) return { ok: false, error: denied }
  if (!UUID.test(clientId)) return { ok: false, error: "That client doesn't exist." }

  const loaded = await loadClient(clientId)
  if (!loaded.ok) return { ok: false, error: loaded.error }
  const { supabase, client } = loaded
  if (!client.avatar_path) return { ok: true, avatarPath: null }

  const { data: saved, error } = await supabase
    .from("clients")
    .update({ avatar_path: null })
    .eq("id", clientId)
    .select("id")
  if (error || !saved?.length) {
    if (error) console.error("[clients] avatar remove failed", error.message)
    return { ok: false, error: "Couldn't remove the picture. Try again." }
  }
  if (isAvatarPath(client.avatar_path, clientId)) {
    await supabase.storage.from(AVATAR_BUCKET).remove([client.avatar_path])
  }
  refresh()
  return { ok: true, avatarPath: null }
}
