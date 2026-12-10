import type { ZernioMediaItem, ZernioPlatformEntry, ZernioPostBody } from "@/lib/zernio/content"
import { takesFirstComment, type PostPlatform, type TargetSettings } from "./constants"
import { wallClock } from "./time"
import { tagLinks, tagUrl, type UtmRule } from "./utm"

/**
 * Builds Zernio's POST /v1/posts body from our post (pure, so it can be checked without
 * Zernio). Field names follow docs/plans/content/02-zernio-api.md.
 */

export type BodyTarget = {
  zernioAccountId: string
  platform: PostPlatform
  customContent: string | null
  customMediaIds: string[] | null
  settings: TargetSettings
}

export type BodyMedia = { kind: "image" | "video" | "document"; url: string; altText: string | null }

export function platformData(platform: PostPlatform, s: TargetSettings, utm: UtmRule | null = null): Record<string, unknown> | undefined {
  const d: Record<string, unknown> = {}
  if (platform === "instagram" && s.contentType === "story") d.contentType = "story"
  if (platform === "facebook" && s.contentType === "reel") d.contentType = "reel"
  if (platform === "facebook" && s.contentType === "story") d.contentType = "story"
  if (platform === "youtube") {
    if (s.title?.trim()) d.title = s.title.trim().slice(0, 100)
    d.visibility = s.visibility ?? "public"
  }
  if (platform === "pinterest") {
    if (s.boardId?.trim()) d.boardId = s.boardId.trim()
    if (s.title?.trim()) d.title = s.title.trim().slice(0, 100)
    if (s.link?.trim()) d.link = tagUrl(s.link.trim(), utm, platform)
  }
  if (platform === "googlebusiness") {
    const special = s.topicType === "OFFER" || s.topicType === "EVENT"
    if (special) {
      // Offers and events (docs/plans/content-upgrade/00-plan.md, feature 5). Google ignores a
      // button on an offer, so none is sent with one.
      d.topicType = s.topicType
      d.event = {
        title: (s.eventTitle ?? "").trim().slice(0, 58),
        schedule: {
          startDate: s.startDate,
          endDate: s.endDate,
          ...(s.startTime ? { startTime: s.startTime } : {}),
          ...(s.endTime ? { endTime: s.endTime } : {}),
        },
      }
      if (s.topicType === "OFFER") {
        const offer: Record<string, string> = {}
        if (s.couponCode?.trim()) offer.couponCode = s.couponCode.trim().slice(0, 58)
        if (s.redeemUrl?.trim()) offer.redeemOnlineUrl = tagUrl(s.redeemUrl.trim(), utm, platform)
        if (s.terms?.trim()) offer.termsConditions = s.terms.trim().slice(0, 5000)
        if (Object.keys(offer).length) d.offer = offer
      }
    }
    if (s.ctaType && s.topicType !== "OFFER") {
      d.callToAction = s.ctaType === "CALL" ? { type: "CALL" } : { type: s.ctaType, url: tagUrl(s.ctaUrl?.trim() ?? "", utm, platform) }
    }
  }
  if (s.firstComment?.trim() && takesFirstComment(platform)) d.firstComment = tagLinks(s.firstComment.trim().slice(0, 2000), utm, platform)
  return Object.keys(d).length ? d : undefined
}

const item = (m: BodyMedia): ZernioMediaItem => ({
  type: m.kind,
  url: m.url,
  ...(m.altText ? { altText: m.altText.slice(0, 500) } : {}),
})

export function buildPostBody(input: {
  postId: string
  clientId: string
  content: string
  mediaIds: string[]
  targets: BodyTarget[]
  media: Map<string, BodyMedia>
  timezone: string
  /** UTC instant, or null to publish now. */
  scheduledFor: string | null
  /** Tracking tags for links to the client's own site, or null to leave links alone. */
  utm?: UtmRule | null
}): ZernioPostBody {
  const utm = input.utm ?? null
  const pick = (ids: string[]) => ids.map((id) => input.media.get(id)).filter((m): m is BodyMedia => Boolean(m)).map(item)

  const platforms: ZernioPlatformEntry[] = input.targets.map((t) => {
    const entry: ZernioPlatformEntry = { platform: t.platform, accountId: t.zernioAccountId }
    // With tracking tags on, every account gets its own text: the tag names the platform.
    const text = tagLinks(t.customContent ?? input.content, utm, t.platform)
    if (text !== input.content) entry.customContent = text
    if (t.customMediaIds) entry.customMedia = pick(t.customMediaIds)
    const data = platformData(t.platform, t.settings, utm)
    if (data) entry.platformSpecificData = data
    return entry
  })

  const body: ZernioPostBody = {
    content: input.content,
    platforms,
    metadata: { content_post_id: input.postId, client_id: input.clientId },
    externalId: input.postId,
  }
  const media = pick(input.mediaIds)
  if (media.length) body.mediaItems = media

  const tiktok = input.targets.find((t) => t.platform === "tiktok")
  if (tiktok) {
    body.tiktokSettings = {
      privacy_level: tiktok.settings.privacy ?? "PUBLIC_TO_EVERYONE",
      allow_comment: tiktok.settings.allowComments ?? true,
      allow_duet: false,
      allow_stitch: false,
      content_preview_confirmed: Boolean(tiktok.settings.consent),
      express_consent_given: Boolean(tiktok.settings.consent),
    }
  }

  if (input.scheduledFor) {
    body.scheduledFor = wallClock(input.scheduledFor, input.timezone)
    body.timezone = input.timezone
  } else {
    body.publishNow = true
  }
  return body
}

/** The Idempotency-Key for one version of a post or article. */
export const sendKey = (kind: "post" | "article", id: string, version: number, action = "send") =>
  `lm-${kind}-${id}-v${version}-${action}`
