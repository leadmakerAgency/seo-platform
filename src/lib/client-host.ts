/**
 * What the client address (ONBOARDING_HOST, connect.leadmaker.agency) serves. Every kind of link
 * we send to clients or their customers must be here: a missing one is a "Not found" for them.
 */

/** The onboarding wizard, `/<client>-<token>`. */
const ONBOARDING_PAGE = /^\/(?:[a-z0-9-]+-)?[A-Za-z0-9]{22}$/

const OPEN_PAGES = [
  // The LeadMaker Connector's help page and zip (linked from the wizard), and our page reader's note.
  /^\/(?:connector|bot)$/,
  /^\/downloads\//,
  // A client's own page: requests, and posts and articles to approve.
  /^\/c\/[A-Za-z0-9_-]{20,128}$/,
  // A customer's review page (review requests), its "stop" page and the review-site redirect.
  /^\/r\/[A-Za-z0-9]{22}(?:\/(?:go|stop))?$/,
  // A client's monthly report and its PDF, and the weekly one with its files.
  /^\/report\/(?:[A-Za-z0-9]{22}(?:\/pdf)?|week\/[A-Za-z0-9]{22}(?:\/(?:pdf|xlsx))?)$/,
]

/** The app page behind a path on the client address, or null when nothing may answer there. */
export function clientHostPage(pathname: string): string | null {
  if (OPEN_PAGES.some((page) => page.test(pathname))) return pathname
  if (pathname === "/") return "/onboard"
  if (pathname === "/done") return "/onboard/done"
  if (ONBOARDING_PAGE.test(pathname)) return `/onboard${pathname}`
  return null
}
