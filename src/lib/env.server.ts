import "server-only"

/**
 * Server-only secrets, read lazily (never at module top level).
 * Locally in .env.local; on DigitalOcean as Encrypted, Run Time variables.
 * Never in .env.production or any NEXT_PUBLIC_ variable.
 */

export function hasZernioApiKey() {
  return Boolean(process.env.ZERNIO_API_KEY)
}

export function getZernioApiKey(): string {
  const key = process.env.ZERNIO_API_KEY
  if (!key) {
    throw new Error(
      "Missing ZERNIO_API_KEY. Add it to .env.local (and to the host as an encrypted Run Time variable).",
    )
  }
  return key
}

export function getZernioWebhookSecret(): string | null {
  return process.env.ZERNIO_WEBHOOK_SECRET || null
}

/** DataForSEO: API login (account email) and API password from app.dataforseo.com/api-access. */
export function hasDataForSeo() {
  return Boolean(process.env.DATAFORSEO_LOGIN && process.env.DATAFORSEO_PASSWORD)
}

export function getDataForSeoAuth(): string {
  const login = process.env.DATAFORSEO_LOGIN
  const password = process.env.DATAFORSEO_PASSWORD
  if (!login || !password) {
    throw new Error(
      "Missing DATAFORSEO_LOGIN or DATAFORSEO_PASSWORD. Add them to .env.local (and to the host as encrypted Run Time variables).",
    )
  }
  return `Basic ${Buffer.from(`${login}:${password}`).toString("base64")}`
}

/** https://api.dataforseo.com, or https://sandbox.dataforseo.com for free sample data. */
export function getDataForSeoBase(): string {
  return (process.env.DATAFORSEO_API_BASE || "https://api.dataforseo.com").replace(/\/+$/, "")
}

export function isDataForSeoSandbox(): boolean {
  return getDataForSeoBase().includes("sandbox")
}

export function getZernioApiBase(): string {
  return (process.env.ZERNIO_API_BASE || "https://zernio.com/api/v1").replace(/\/+$/, "")
}

/**
 * Zernio API v2 lives on its own host (`zernio.com/api/v2` doesn't exist). A ZERNIO_API_BASE that
 * points somewhere else (a local stand-in) keeps its host, with /v1 swapped for /v2.
 */
export function getZernioApiV2Base(): string {
  const v1 = getZernioApiBase()
  return /^https:\/\/((www|api)\.)?zernio\.com(\/|$)/.test(v1)
    ? "https://api.zernio.com/v2"
    : v1.replace(/\/v1$/, "/v2")
}

// ---------------------------------------------------------------------------
// Client onboarding link
// ---------------------------------------------------------------------------

/** The onboarding subdomain (e.g. connect.leadmaker.agency), or null while not set up. */
export function getOnboardingHost(): string | null {
  return process.env.ONBOARDING_HOST?.trim().toLowerCase() || null
}

/** Public base for onboarding links: the subdomain when set, else <app>/onboard. */
export function onboardingBase(appOrigin: string): string {
  const base = process.env.ONBOARDING_BASE_URL?.trim().replace(/\/+$/, "")
  return base && /^https:\/\//.test(base) ? base : `${appOrigin}/onboard`
}

export function onboardingLinkUrl(appOrigin: string, slug: string, token: string) {
  return `${onboardingBase(appOrigin)}/${slug}-${token}`
}

/** Where Zernio sends the client back after an onboarding sign-in. */
export function onboardingDoneUrl(appOrigin: string) {
  return `${onboardingBase(appOrigin)}/done`
}

/**
 * The agency Google account clients add to Search Console (Restricted) and GA4 (Viewer). The
 * team signs in with it to connect Search Console through Zernio. GOOGLE_AGENCY_EMAIL, else the
 * older GOOGLE_REPORTING_EMAIL, else the agency access email (websites@leadmaker.agency).
 */
export function getGoogleReportingEmail(): string {
  return (
    process.env.GOOGLE_AGENCY_EMAIL?.trim() ||
    process.env.GOOGLE_REPORTING_EMAIL?.trim() ||
    getAgencyAccessEmail()
  )
}

/** The email clients invite to their website (WordPress admin, Webflow, Shopify...). */
export function getAgencyAccessEmail(): string {
  return process.env.AGENCY_ACCESS_EMAIL?.trim() || "websites@leadmaker.agency"
}

/** Claude API (Backlinks top 30 review). Optional: without it the rules pick the top 30. */
export function hasAnthropicKey() {
  return Boolean(process.env.ANTHROPIC_API_KEY)
}

// ---------------------------------------------------------------------------
// GitHub App "LeadMaker Publisher" (Git-based CMS sites, docs/plans/git-cms/05)
// ---------------------------------------------------------------------------

export type GitHubAppConfig = {
  appId: string
  slug: string
  clientId: string
  clientSecret: string
  privateKey: string
}

/**
 * The LeadMaker Connector (WordPress plugin) for everyone who manages connections. Until then it's
 * a pilot: only admins see it (docs/plans/wp-connector/12-rollout.md). Not a secret.
 */
export function isWpConnectorEnabled(): boolean {
  return process.env.WP_CONNECTOR_ENABLED === "1"
}

/** True when the app can sign in and swap install codes (the token option works without it). */
export function hasGitHubApp(): boolean {
  return Boolean(
    process.env.GITHUB_APP_ID &&
      process.env.GITHUB_APP_SLUG &&
      process.env.GITHUB_APP_CLIENT_ID &&
      process.env.GITHUB_APP_CLIENT_SECRET &&
      process.env.GITHUB_APP_PRIVATE_KEY,
  )
}

export function getGitHubApp(): GitHubAppConfig {
  const appId = process.env.GITHUB_APP_ID?.trim()
  const slug = process.env.GITHUB_APP_SLUG?.trim()
  const clientId = process.env.GITHUB_APP_CLIENT_ID?.trim()
  const clientSecret = process.env.GITHUB_APP_CLIENT_SECRET?.trim()
  const key = process.env.GITHUB_APP_PRIVATE_KEY
  if (!appId || !slug || !clientId || !clientSecret || !key) {
    throw new Error(
      "Missing GITHUB_APP_ID, GITHUB_APP_SLUG, GITHUB_APP_CLIENT_ID, GITHUB_APP_CLIENT_SECRET or GITHUB_APP_PRIVATE_KEY. Add them to .env.local (and to the host as encrypted Run Time variables).",
    )
  }
  // Hosts often store the PEM on one line with literal \n.
  const privateKey = key.includes("\n") ? key.replace(/\n/g, "\n") : key
  return { appId, slug, clientId, clientSecret, privateKey: privateKey.trim() + "\n" }
}

export function getGitHubWebhookSecret(): string | null {
  return process.env.GITHUB_APP_WEBHOOK_SECRET || null
}

// ---------------------------------------------------------------------------
// Reviews: review requests by email (Twilio SendGrid) and text (Twilio), docs/plans/reviews/
// Both optional: without them the team shares each customer's link by hand.
// ---------------------------------------------------------------------------

/** "reviews@reviews.leadmaker.agency": a verified sender, or on an authenticated domain, in SendGrid. */
function reviewsEmailFrom(): string | null {
  const from = process.env.REVIEWS_EMAIL_FROM?.trim().toLowerCase()
  return from && /^[^@\s<>",;]+@[^@\s<>",;]+\.[a-z]{2,}$/.test(from) ? from : null
}

export function hasReviewEmail(): boolean {
  return Boolean(process.env.SENDGRID_API_KEY?.trim() && reviewsEmailFrom())
}

/** SENDGRID_REGION=eu only for an EU-pinned SendGrid subuser (api.eu.sendgrid.com). */
export function getReviewEmailConfig(): { apiKey: string; from: string; apiBase: string } {
  const apiKey = process.env.SENDGRID_API_KEY?.trim()
  const from = reviewsEmailFrom()
  if (!apiKey || !from) throw new Error("Missing SENDGRID_API_KEY or REVIEWS_EMAIL_FROM.")
  const eu = process.env.SENDGRID_REGION?.trim().toLowerCase() === "eu"
  return { apiKey, from, apiBase: eu ? "https://api.eu.sendgrid.com" : "https://api.sendgrid.com" }
}

/**
 * Monthly reports (docs/plans/monthly-report/07-send.md) go through the same SendGrid account.
 * REPORTS_EMAIL_FROM (e.g. "reports@leadmaker.agency", a verified sender) is optional: without
 * it reports go from REVIEWS_EMAIL_FROM.
 */
function reportsEmailFrom(): string | null {
  const from = process.env.REPORTS_EMAIL_FROM?.trim().toLowerCase()
  return from && /^[^@\s<>",;]+@[^@\s<>",;]+\.[a-z]{2,}$/.test(from) ? from : reviewsEmailFrom()
}

export function hasReportEmail(): boolean {
  return Boolean(process.env.SENDGRID_API_KEY?.trim() && reportsEmailFrom())
}

export function getReportEmailConfig(): { apiKey: string; from: string; apiBase: string } {
  const apiKey = process.env.SENDGRID_API_KEY?.trim()
  const from = reportsEmailFrom()
  if (!apiKey || !from) throw new Error("Missing SENDGRID_API_KEY or REPORTS_EMAIL_FROM.")
  const eu = process.env.SENDGRID_REGION?.trim().toLowerCase() === "eu"
  return { apiKey, from, apiBase: eu ? "https://api.eu.sendgrid.com" : "https://api.sendgrid.com" }
}

/** TWILIO_FROM is a number in +1… form, or a Messaging Service SID (MG…). */
export function hasReviewSms(): boolean {
  return Boolean(
    process.env.TWILIO_ACCOUNT_SID?.trim() &&
    process.env.TWILIO_AUTH_TOKEN?.trim() &&
    process.env.TWILIO_FROM?.trim(),
  )
}

export function getReviewSmsConfig(): { accountSid: string; authToken: string; from: string } {
  const accountSid = process.env.TWILIO_ACCOUNT_SID?.trim()
  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim()
  const from = process.env.TWILIO_FROM?.trim()
  if (!accountSid || !authToken || !from)
    throw new Error("Missing TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN or TWILIO_FROM.")
  return { accountSid, authToken, from }
}

/**
 * Where customers' review pages are served: the client host (connect.leadmaker.agency) when it
 * is set up, else the app itself. Fixed on each request when it is created.
 */
export function reviewLinkBase(appOrigin: string): string {
  const host = getOnboardingHost()
  if (host && /^[a-z0-9.-]+$/.test(host)) return `https://${host}`
  return appOrigin.replace(/\/+$/, "")
}

/**
 * Content: unused images inside article bodies are only listed (a dry run) unless this is "on".
 * Then the daily content job removes them (docs/plans/content-upgrade/00-plan.md, feature 9).
 */
export function contentInlineCleanupOn(): boolean {
  return process.env.CONTENT_INLINE_CLEANUP === "on"
}
