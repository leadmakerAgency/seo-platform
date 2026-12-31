import { z } from "zod"

import type { Evidence } from "./page-check"
import type { PostType } from "./constants"

/** The answer of the check of one weekly place (place-check.ts), shown before it's saved. Pure. */
export type PlaceCheck = {
  /** 1–5 against the setup; null when only the page could be read. */
  topicFit: number | null
  countryFit: number | null
  verdict: "post_here" | "ok" | "avoid" | null
  matches: string | null
  why: string | null
  evidence: Evidence[]
  checkedPage: boolean
  rulesNote: string | null
  rulesUrl: string | null
  /** What the page suggests posting there. */
  postTypes: PostType[]
  /** From the catalog: why this site is a weak choice for anyone. */
  warning: string | null
  /** Why the relevance couldn't be checked. */
  note: string | null
}

/** The answer for a One-time site added by hand. */
export type ListingCheck = {
  fit: number | null
  matches: string | null
  why: string | null
  whatToDo: string | null
  /** The page or the whole site no longer exists. */
  gone: boolean
  warning: string | null
  note: string | null
}

export const listingCheckSchema = z.object({
  fit: z.number().int().min(1).max(5).nullable(),
  matches: z.string().max(200).nullable(),
  why: z.string().max(400).nullable(),
  whatToDo: z.string().max(40).nullable(),
})

const TESTS = ["topic", "country", "rules", "public", "listed", "links", "alive", "clean", "found"] as const
const fit = z.number().int().min(1).max(5).nullable()

/** The part that's saved with the site; it comes back from the browser, so the shape is checked. */
export const checkSchema = z.object({
  topicFit: fit,
  countryFit: fit,
  verdict: z.enum(["post_here", "ok", "avoid"]).nullable(),
  matches: z.string().max(200).nullable(),
  why: z.string().max(400).nullable(),
  evidence: z
    .array(z.object({ test: z.enum(TESTS), ok: z.boolean().nullable(), note: z.string().max(300) }))
    .max(12),
  checkedPage: z.boolean(),
  rulesUrl: z.string().max(1000).regex(/^https?:\/\/\S+$/i).nullable(),
})

export const checkFields = (c: z.infer<typeof checkSchema>) => ({
  topic_fit: c.topicFit,
  country_fit: c.countryFit,
  verdict: c.verdict,
  matches: c.matches,
  why: c.why,
  evidence: c.evidence,
  checked_page: c.checkedPage,
  ...(c.rulesUrl ? { rules_url: c.rulesUrl } : {}),
})
