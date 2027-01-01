import { z } from "zod"

import { POST_TYPE_LABELS, type PostType } from "./constants"

/** Forms of the Link report (plan 13, Phase 6). */

const TYPES = Object.keys(POST_TYPE_LABELS) as [PostType, ...PostType[]]

/** Links in one pasted list or file. */
export const MAX_LINKS = 2000
/** Sent to the database in groups of this size. */
export const LINKS_PER_CALL = 200

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date.")
const link = z.string().trim().max(2000, "That link is too long.").regex(/^https?:\/\/\S+$/i, "Use a full link starting with https://")

export const newLinksSchema = z.object({
  madeBy: z.enum(["team", "vendor"], "Say who made these links."),
  fileName: z.string().trim().max(200).nullable(),
  /** From the first group's answer, so the whole list can be undone as one. */
  importId: z.uuid().nullable(),
  links: z
    .array(
      z.object({
        url: link,
        type: z.enum(TYPES, "Pick a type."),
        liveOn: day,
        siteName: z.string().trim().max(200).nullable(),
        title: z.string().trim().max(300).nullable(),
        // Extra information: a broken one is dropped, the link itself still counts.
        targetUrl: z.string().trim().max(1000).regex(/^https?:\/\/\S+$/i).nullable().catch(null),
      }),
    )
    .min(1, "There are no links to add.")
    .max(LINKS_PER_CALL),
})
export type NewLinksInput = z.input<typeof newLinksSchema>

export const editLinkSchema = z.object({
  id: z.uuid(),
  type: z.enum(TYPES, "Pick a type."),
  /** Null when the link belongs to one of the client's weekly sites; the site gives the name. */
  siteName: z.string().trim().min(1, "Give the website's name.").max(200, "Keep the name under 200 characters.").nullable(),
  url: link,
  liveOn: day,
  targetUrl: z.union([z.literal(""), link.max(1000, "That link is too long.")]),
  title: z.string().trim().max(300, "Keep it under 300 characters."),
})
export type EditLinkInput = z.input<typeof editLinkSchema>

/** "Check now" opens this many pages in one call, so it always finishes in time. */
export const CHECKS_PER_CALL = 8
export const checkNowSchema = z
  .array(z.object({ source: z.enum(["post", "listing"]), id: z.uuid() }))
  .min(1)
  .max(CHECKS_PER_CALL)
export type CheckNowInput = z.input<typeof checkNowSchema>
