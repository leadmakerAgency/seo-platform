import "server-only"

import { getZernioWebhookSecret } from "@/lib/env.server"
import { findOurWebhook, listWebhooks, missingWebhookEvents, saveWebhook } from "@/lib/zernio/client"

/**
 * Keeps Zernio's webhook complete (hourly job). The app's list of events grows with new features,
 * but Zernio only knows the list from the day someone clicked "Register webhook": post events were
 * added after that and never arrived. The address isn't changed here, it's where events arrive now.
 */
export async function healWebhook(origin: string): Promise<"ok" | "fixed" | "skipped"> {
  const secret = getZernioWebhookSecret()
  if (!secret || secret.length < 32) return "skipped"
  const url = `${origin}/api/webhooks/zernio`
  const hook = findOurWebhook(await listWebhooks(), url)
  // Review events need a Zernio plan with Inbox; without it they stay missing, which is fine.
  if (hook && hook.isActive !== false && !missingWebhookEvents(hook).some((e) => !e.startsWith("review."))) return "ok"
  if (!hook && !/^https:\/\/(?!localhost|127\.|0\.)/.test(origin)) return "skipped"
  await saveWebhook(hook?.url ?? url, secret)
  console.log(`[zernio] webhook ${hook ? "updated: events were missing or it was off" : "registered"}`)
  return "fixed"
}
