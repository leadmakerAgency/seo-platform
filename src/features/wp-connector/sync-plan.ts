/**
 * When and how to sync a connector site's pages (docs/plans/wp-connector/04). Pure, checked in
 * scripts/wp-connector-check.ts. The state lives in wp_connections.detected.sync.
 *
 * - A full sync lists every page (100 a request, by ID with a cursor so nothing is skipped when
 *   the site changes meanwhile); it runs after connecting, then weekly, and can resume across
 *   cron runs. At the end, pages it didn't see are marked deleted.
 * - An incremental sync lists only what changed since the last sync (minus 5 minutes of slack),
 *   including trashed posts; it runs every 6 hours, on "Sync now", and when the page is viewed.
 */

export type SyncState = {
  mode?: "full" | "incremental"
  /**
   * The run in progress: when it started, the number of the next request, and the ID of the
   * last item read (the next request lists the items after it).
   */
  started_at?: string
  page?: number
  after_id?: number
  since?: string
  total?: number
  last_full_at?: string
  last_incremental_at?: string
  last_error?: string
  /** Set while a run is going; another run waits until it's 3 minutes old. */
  running_at?: string
}

export type SyncPlan = {
  mode: "full" | "incremental"
  startedAt: string
  page: number
  /** List the items with an ID above this one (0 at the start). */
  afterId: number
  /** Incremental only: list items modified after this time. */
  since: string | null
  resumed: boolean
}

export const FULL_EVERY_MS = 7 * 24 * 3600_000
export const INCREMENTAL_EVERY_MS = 6 * 3600_000
export const SLACK_MS = 5 * 60_000
export const STALE_LOCK_MS = 3 * 60_000

const ms = (iso: string | undefined) => (iso ? Date.parse(iso) : Number.NaN)

/** Whether another run holds the site right now. */
export function isLocked(state: SyncState, now: Date) {
  const at = ms(state.running_at)
  return Number.isFinite(at) && now.getTime() - at < STALE_LOCK_MS
}

/**
 * What to do now, or null when nothing is due.
 * `want`: "auto" (cron), "incremental" (page view / Sync now, every `minGapMs`), or "full".
 */
export function planSync(
  state: SyncState,
  now: Date,
  want: "auto" | "incremental" | "full" = "auto",
  minGapMs = INCREMENTAL_EVERY_MS,
): SyncPlan | null {
  const t = now.getTime()
  // A run that stopped halfway goes on where it was.
  if (state.mode && state.started_at && state.page && state.page > 1 && want !== "full") {
    return {
      mode: state.mode,
      startedAt: state.started_at,
      page: state.page,
      afterId: state.after_id ?? 0,
      since: state.mode === "incremental" ? (state.since ?? null) : null,
      resumed: true,
    }
  }
  const lastFull = ms(state.last_full_at)
  if (want === "full" || !Number.isFinite(lastFull) || t - lastFull > FULL_EVERY_MS) {
    return {
      mode: "full",
      startedAt: now.toISOString(),
      page: 1,
      afterId: 0,
      since: null,
      resumed: false,
    }
  }
  const lastInc = Math.max(lastFull, ms(state.last_incremental_at) || 0)
  const gap = want === "auto" ? INCREMENTAL_EVERY_MS : minGapMs
  if (t - lastInc < gap) return null
  return {
    mode: "incremental",
    startedAt: now.toISOString(),
    page: 1,
    afterId: 0,
    since: new Date(lastInc - SLACK_MS).toISOString(),
    resumed: false,
  }
}

/** The state to save after a run: finished, or stopped at `nextPage`. */
export function stateAfter(
  state: SyncState,
  plan: SyncPlan,
  result: {
    done: boolean
    nextPage: number
    afterId: number
    total: number | null
    error: string | null
  },
): SyncState {
  const base: SyncState = {
    last_full_at: state.last_full_at,
    last_incremental_at: state.last_incremental_at,
    total: result.total ?? state.total,
  }
  if (result.error) {
    // Keep the place, so the next run retries the same request.
    return {
      ...base,
      mode: plan.mode,
      started_at: plan.startedAt,
      page: result.nextPage,
      after_id: result.afterId,
      since: plan.since ?? undefined,
      last_error: result.error.slice(0, 300),
    }
  }
  if (!result.done) {
    return {
      ...base,
      mode: plan.mode,
      started_at: plan.startedAt,
      page: result.nextPage,
      after_id: result.afterId,
      since: plan.since ?? undefined,
    }
  }
  return plan.mode === "full"
    ? { ...base, last_full_at: plan.startedAt, last_incremental_at: plan.startedAt }
    : { ...base, last_incremental_at: plan.startedAt }
}
