import { z } from "zod"

/** An account made on a listing or posting site, before it goes to the vault. */
export const loginSchema = z.object({
  siteName: z.string().trim().min(1, "Name the site.").max(120),
  siteUrl: z
    .string()
    .trim()
    .max(500)
    .refine(
      (s) => s === "" || /^https?:\/\/\S+$/i.test(s),
      "Use a full link starting with https://",
    ),
  username: z.string().trim().min(1, "Enter the username or email.").max(200),
  password: z.string().min(1, "Enter the password.").max(500),
  has2fa: z.boolean(),
})
export type LoginInput = z.input<typeof loginSchema>
