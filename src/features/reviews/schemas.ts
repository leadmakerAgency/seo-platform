import { z } from "zod"

/** Inputs of the Reviews page's Server Actions (docs/plans/reviews/03-ui.md). */

const text = (max: number) => z.string().trim().max(max)

export const settingsSchema = z.object({
  google_review_url: text(2000),
  facebook_review_url: text(2000),
  sender_name: text(80),
  reply_to_email: text(254),
  email_subject: text(150).min(1, "Write a subject."),
  email_body: text(2000).refine((v) => v.includes("{link}"), "The email needs {link}."),
  sms_body: text(320).refine((v) => v.includes("{link}"), "The text needs {link}."),
  reminder_days: z.coerce.number().int().min(0, "0 to 14 days.").max(14, "0 to 14 days."),
  feedback_email: text(254),
  reply_tone: text(300),
  reply_signoff: text(120),
  auto_draft: z.boolean(),
})
export type SettingsInput = z.input<typeof settingsSchema>

export const customerSchema = z.object({
  name: text(120),
  email: text(254).nullable(),
  phone: text(40).nullable(),
  note: text(300).nullable(),
})
export type CustomerInput = z.infer<typeof customerSchema>

export const CHANNELS = ["email", "sms"] as const
export type Channel = (typeof CHANNELS)[number]

export const requestsSchema = z.object({
  rows: z
    .array(customerSchema)
    .min(1, "Add at least one customer.")
    .max(500, "Upload at most 500 customers at a time."),
  channels: z.array(z.enum(CHANNELS)).max(2),
  source: z.enum(["manual", "csv"]),
  consent: z.literal(true, { error: "Confirm these customers agreed to be contacted." }),
})
export type RequestsInput = z.input<typeof requestsSchema>

export const replySchema = z
  .string()
  .trim()
  .min(2, "Write a reply first.")
  .max(4000, "Keep the reply under 4,000 characters.")
