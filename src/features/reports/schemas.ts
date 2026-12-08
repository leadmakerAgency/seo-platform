import { z } from "zod"

import { SECTION_KEYS } from "./types"

const uuid = z.uuid()
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-01$/)

export const requestSchema = z.object({ clientId: uuid, month })

export const hiddenSchema = z.object({
  id: uuid,
  section: z.enum(SECTION_KEYS).exclude(["summary"]),
  hidden: z.boolean(),
})

const line = (max: number) => z.string().trim().max(max)

/** The report text (the database cleans it again: report_clean_narrative). */
export const narrativeSchema = z.object({
  summary: line(2000),
  went_well: z.array(line(400)).max(6),
  watching: z.array(line(400)).max(6),
  next_month: z.array(z.object({ area: line(60), text: line(600) })).max(8),
})

export const saveNarrativeSchema = z.object({ id: uuid, narrative: narrativeSchema })

const email = z.email().max(254)

/** Who the report goes to (the database cleans the lists again: report_set_delivery). */
export const sendSchema = z.object({
  id: uuid,
  to: z.array(email).min(1, "Add who the report goes to.").max(5, "Up to 5 people."),
  cc: z.array(email).max(5, "Up to 5 people in CC."),
  message: z.string().trim().max(1000, "Keep the message under 1,000 characters."),
})
