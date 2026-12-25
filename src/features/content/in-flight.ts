import type { ZernioPost } from "@/lib/zernio/content-schemas"

/**
 * The rules for a post that was handed to Zernio and isn't finished yet. Pure, so they can be
 * tested alone (tests/content-in-flight.test.mjs). Instagram, TikTok and YouTube finish seconds
 * to hours after Zernio answers, so "publishing" is never the last word: someone has to look again.
 */

/** A post is looked at again when nobody asked Zernio about it for this long (the 5-minute job). */
export const RECHECK_MS = 4 * 60_000
/** With the post open on someone's screen, sooner. */
export const RECHECK_OPEN_MS = 15_000
/** Uploading the files may take 10 minutes and sending one more; after that the send died. */
export const SEND_LOST_MS = 15 * 60_000

type InFlight = { status: string; zernio_post_id: string | null; scheduled_for: string | null; last_synced_at: string | null }

/** True when Zernio should have news about this post and we haven't asked lately. */
export function needsCheck(p: InFlight, now: number, every = RECHECK_MS): boolean {
  if (!p.zernio_post_id || !["scheduled", "publishing"].includes(p.status)) return false
  // "Publish now" has no scheduled time: it's due from the moment it was sent.
  if (p.scheduled_for && Date.parse(p.scheduled_for) > now) return false
  return !p.last_synced_at || now - Date.parse(p.last_synced_at) >= every
}

/**
 * Zernio puts a post back to "scheduled" while it waits to try a platform again. For us that is
 * still publishing: "Scheduled" would open the editor and let someone send it a second time.
 */
export function statusToStore(ours: string, theirs: string | null | undefined): string | null {
  if (!theirs) return null
  return ours === "publishing" && (theirs === "scheduled" || theirs === "pending_approval") ? "publishing" : theirs
}

/** After these answers nobody knows whether Zernio took the post. */
export const sendIsUncertain = (httpStatus: number) => httpStatus === 0 || httpStatus === 409 || httpStatus >= 500

/** Our post in a list from Zernio. The list's filter isn't trusted: the post must carry our id. */
export function pickOurPost(posts: ZernioPost[], ourId: string, notId: string | null = null): ZernioPost | null {
  return (
    posts.find(
      (p) => p._id !== notId && p.status !== "cancelled" && p.status !== "draft" && (p.externalId === ourId || p.metadata?.content_post_id === ourId),
    ) ?? null
  )
}
