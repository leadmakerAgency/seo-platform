import { z } from "zod"

const month = z
  .string()
  .regex(/^\d{4}-\d{2}$/, "Pick a month.")
  .transform((m) => `${m}-01`)

export const fixedCostSchema = z
  .object({
    id: z.uuid().optional(),
    name: z.string().trim().min(1, "Give the bill a name.").max(80, "Keep the name under 80 characters."),
    amount: z.coerce
      .number({ error: "Enter the monthly amount." })
      .min(0, "The amount can't be negative.")
      .max(99999, "That's more than this page allows."),
    startsMonth: month,
    endsMonth: z
      .string()
      .optional()
      .transform((v) => (v ? v : null))
      .pipe(z.string().regex(/^\d{4}-\d{2}$/, "Pick a month.").transform((m) => `${m}-01`).nullable()),
    split: z.enum(["none", "even_active"]),
    note: z
      .string()
      .trim()
      .max(300, "Keep the note under 300 characters.")
      .optional()
      .transform((v) => (v ? v : null)),
  })
  .refine((v) => !v.endsMonth || v.endsMonth >= v.startsMonth, {
    message: "The last month can't be before the first.",
    path: ["endsMonth"],
  })

export type FixedCostInput = z.input<typeof fixedCostSchema>

export type CostActionResult = { ok: true; message?: string } | { ok: false; error: string; fields?: Record<string, string> }
