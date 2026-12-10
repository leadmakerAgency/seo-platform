/**
 * The Zernio paths the Content page may call (docs/plans/content-upgrade/00-plan.md, section 1a).
 * Everything here is included in Zernio's per-account price. Anything else (X reads, ads,
 * automations, sent messages, balance top-ups, ...) is refused before it leaves the server, so a
 * later change to Content cannot start spending by accident. Pure, so it can be checked alone.
 */

type Rule = readonly [methods: readonly string[], path: RegExp]

const ID = "[A-Za-z0-9_-]{1,100}"

const ALLOWED: readonly Rule[] = [
  [["GET", "POST"], /^\/posts$/],
  [["GET", "PUT", "DELETE"], new RegExp(`^/posts/${ID}$`)],
  [["POST"], new RegExp(`^/posts/${ID}/(retry|edit|unpublish)$`)],
  [["POST"], /^\/tools\/validate\/post$/],
  [["POST"], /^\/media\/presign$/],
  [["POST"], /^\/connect\/wordpress\/token$/],
  [["GET"], new RegExp(`^/accounts/${ID}/blogs$`)],
  [["GET", "POST"], new RegExp(`^/accounts/${ID}/blogs/${ID}/articles$`)],
  [["GET", "PATCH", "DELETE"], new RegExp(`^/accounts/${ID}/blogs/${ID}/articles/${ID}$`)],
  // Post results and best times: included in the per-account price. Never asked for X (see
  // PAID_PLATFORMS: X bills every read), which the callers in content.ts enforce.
  [["GET"], /^\/analytics$/],
  [["GET"], /^\/analytics\/best-time$/],
]

export function isAllowedContentCall(method: string, path: string): boolean {
  const clean = path.split("?")[0]
  return ALLOWED.some(([methods, re]) => methods.includes(method.toUpperCase()) && re.test(clean))
}

/** Platforms Zernio charges per post or per read for. Content never sends to or reads from them. */
export const PAID_PLATFORMS: ReadonlySet<string> = new Set(["twitter"])
