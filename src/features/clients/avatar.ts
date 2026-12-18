/**
 * Client profile pictures: shared by the browser (picker), the Server Action (checks) and the
 * image route. Pure, no server-only imports.
 *
 * A picture lives in the private `client-avatars` bucket at "<client_id>/<uuid>.<ext>"
 * (`clients.avatar_path`, migration 0121). Every new picture gets a new path, so its URL can be
 * cached forever. Without one, the initials show.
 */

export const AVATAR_BUCKET = "client-avatars"

/** What the server stores at most (the bucket has the same limit). */
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024
/** What a person may pick; the browser shrinks it to AVATAR_SIZE before sending. */
export const AVATAR_PICK_MAX_BYTES = 10 * 1024 * 1024
/** Width and height of the stored square picture, in pixels. */
export const AVATAR_SIZE = 512

export type AvatarType = "image/jpeg" | "image/png" | "image/webp"
export const AVATAR_TYPES: readonly AvatarType[] = ["image/jpeg", "image/png", "image/webp"]
export const AVATAR_EXT: Record<AvatarType, "jpg" | "png" | "webp"> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
}

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
const PATH = new RegExp(`^(${UUID})/${UUID}\\.(webp|jpg|png)$`)

/** A stored picture path ("<client_id>/<uuid>.<ext>"), optionally of one client. */
export function isAvatarPath(path: unknown, clientId?: string): path is string {
  if (typeof path !== "string") return false
  const m = PATH.exec(path)
  return Boolean(m && (clientId === undefined || m[1] === clientId))
}

/** Where the app serves a stored picture (the route checks the person may see the client). */
export function avatarUrl(path: string | null | undefined): string | null {
  return isAvatarPath(path) ? `/api/clients/avatar?path=${encodeURIComponent(path)}` : null
}

/**
 * The image type from the file's first bytes, never from its name or the browser's claim.
 * JPEG: FF D8 FF · PNG: 89 50 4E 47 0D 0A 1A 0A · WebP: "RIFF" .... "WEBP".
 */
export function sniffAvatarType(bytes: Uint8Array): AvatarType | null {
  const at = (i: number, ...want: number[]) => want.every((b, j) => bytes[i + j] === b)
  if (bytes.length >= 3 && at(0, 0xff, 0xd8, 0xff)) return "image/jpeg"
  if (bytes.length >= 8 && at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png"
  if (bytes.length >= 12 && at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) {
    return "image/webp"
  }
  return null
}

/** The letters shown when there's no picture (the same two letters the app always showed). */
export function clientInitials(name: string | null | undefined): string {
  return (name ?? "").trim().slice(0, 2).toUpperCase()
}
