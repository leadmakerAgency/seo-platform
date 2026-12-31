/** How one planned search ended: from the cache, answered live, or failed. */
export type SearchOutcome = "cached" | "answered" | "failed"

/** This many batches in a row without one live answer means DataForSEO is down. */
export const MAX_BAD_BATCHES = 2

export const OUTAGE_MESSAGE =
  "DataForSEO isn't answering right now, so the search was stopped. Try again later. Searches that already worked are saved and free next time."

/** Batches in a row where every live search failed. A batch served from the cache says nothing. */
export function badBatches(before: number, batch: SearchOutcome[]): number {
  const live = batch.filter((o) => o !== "cached")
  if (live.length === 0) return before
  return live.includes("answered") ? 0 : before + 1
}
