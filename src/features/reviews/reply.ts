import "server-only"

import { ZernioError } from "@/lib/zernio/client"
import {
  deleteReviewReply,
  editFacebookReply,
  getFacebookThread,
  replyToReview,
  type ReviewRow,
} from "@/lib/zernio/reviews"

/**
 * Sending a reply, per platform. Google keeps one reply: sending again replaces it, and it can be
 * deleted. On Facebook every send adds a public comment that no app can delete, so there an
 * existing reply is only ever edited, and we look at the live review before sending anything.
 */

/** What review_claim_reply returns. */
export type Claim = {
  client_id: string
  zernio_review_id: string
  platform: string
  has_reply: boolean
}

/** Nothing was sent because Facebook shows something else than our page did. `row` is the truth. */
export class ReplyChangedError extends Error {
  readonly row: ReviewRow
  constructor(message: string, row: ReviewRow) {
    super(message)
    this.name = "ReplyChangedError"
    this.row = row
  }
}

/**
 * `editing`: the reply the person had in front of them (null = they were posting a first one).
 * It comes from their screen, so an old tab can't overwrite a reply they never saw.
 */
export async function sendReply(
  claim: Claim,
  text: string,
  editing: string | null,
): Promise<ReviewRow | null> {
  const id = claim.zernio_review_id
  if (claim.platform !== "facebook") return replyToReview(id, text)

  const live = await getFacebookThread(id)
  if (!live) throw new Error("Couldn't read this review on Facebook, so nothing was sent.")

  if (editing === null) {
    if (live.row.has_reply)
      throw new ReplyChangedError(
        "This review already has a reply on Facebook, so yours wasn't posted. Check it, then edit that one.",
        live.row,
      )
    // One key per review, whatever the text: after a send that timed out, a second try gets the
    // first answer (same text) or is refused (new text), and never adds another comment.
    return replyToReview(id, text, `review-reply:${id}`)
  }

  if (!live.row.has_reply)
    throw new ReplyChangedError(
      "This reply isn't on Facebook any more, so there was nothing to edit. You can post a new one.",
      live.row,
    )
  // An earlier try that timed out did land.
  if (live.row.reply_text === text) return live.row
  if (live.row.reply_text !== editing)
    throw new ReplyChangedError(
      "The reply on Facebook has changed, so yours wasn't saved. Check the new one, then edit it.",
      live.row,
    )
  if (!live.commentId)
    throw new Error("Shockwave can't edit this reply. Change it on Facebook instead.")
  try {
    await editFacebookReply(live.commentId, text)
  } catch (error) {
    if (error instanceof ZernioError && error.status === 403 && error.code === "platform_api_error")
      throw new Error(
        "Facebook refused the edit. A reply written on Facebook or in another app can only be changed there.",
      )
    throw error
  }
  // The edit answers the comment, not the review, and a read right after may still be the old text.
  return { ...live.row, reply_text: text }
}

export async function removeReply(claim: Claim): Promise<ReviewRow | null> {
  if (claim.platform === "facebook")
    throw new Error("Facebook doesn't let apps delete a reply. Delete it on Facebook.")
  if (!claim.has_reply) throw new Error("This review has no reply to remove.")
  return deleteReviewReply(claim.zernio_review_id)
}
