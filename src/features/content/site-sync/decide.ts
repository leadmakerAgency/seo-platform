/**
 * What a check of the client's site means for our articles (docs/plans/site-sync/00-plan.md,
 * sections 3 and 5). Pure: no network, no database, tested in tests/site-sync.test.mjs.
 * The rule behind all of it: only a clear answer changes an article.
 */

/** An article of ours as the Git check sees it. */
export type GitKnown = {
  id: string
  /** The post file we wrote (for a removed article: where it was). */
  path: string
  blob: string | null
  /** The last file version seen on the site, so an edit is looked at once. */
  seen: string | null
  state: "published" | "deleted" | "hidden"
  /** Being sent right now, or committed in the last two minutes. */
  busy: boolean
}

export type GitVerdict =
  | { id: string; kind: "same" | "busy" }
  /** Another version of the file: read it (edited, or switched to a draft, or back on). */
  | { id: string; kind: "look"; path: string; blob: string }
  /** The same content under another name. */
  | { id: string; kind: "moved"; path: string; blob: string }
  /** A removed article's own file is there again. */
  | { id: string; kind: "back"; path: string; blob: string }
  /** Not in the folder: the commit history says what happened. */
  | { id: string; kind: "missing"; path: string }

/** Compares what we published with every file in the post folders. */
export function decideGit(articles: GitKnown[], files: Map<string, string>): GitVerdict[] {
  const claimed = new Set(articles.filter((a) => a.state !== "deleted").map((a) => a.path))
  const byBlob = new Map<string, string[]>()
  for (const [path, blob] of files) byBlob.set(blob, [...(byBlob.get(blob) ?? []), path])
  const taken = new Set<string>()
  const elsewhere = (a: GitKnown) => {
    const path = a.blob ? byBlob.get(a.blob)?.find((p) => p !== a.path && !claimed.has(p) && !taken.has(p)) : undefined
    if (path) taken.add(path)
    return path
  }

  return articles.map((a): GitVerdict => {
    if (a.busy) return { id: a.id, kind: "busy" }
    const here = files.get(a.path)
    if (a.state === "deleted") {
      // Only our own content counts as "back": a new post at the old address is someone else's.
      if (here && here === a.blob) return { id: a.id, kind: "back", path: a.path, blob: here }
      const other = elsewhere(a)
      return other ? { id: a.id, kind: "back", path: other, blob: a.blob! } : { id: a.id, kind: "same" }
    }
    if (here) {
      const known = a.seen ?? a.blob
      if (here === known) return { id: a.id, kind: "same" }
      return { id: a.id, kind: "look", path: a.path, blob: here }
    }
    const other = elsewhere(a)
    return other ? { id: a.id, kind: "moved", path: other, blob: a.blob! } : { id: a.id, kind: "missing", path: a.path }
  })
}

/** What the last commit that touched a missing file says. */
export type CommitStory = {
  /** The file's entry in that commit, or null when GitHub doesn't list it. */
  file: { status: string; filename: string; previous: string | null } | null
}

/** Deleted, renamed (GitHub also recognises renamed and edited files), or not clear. */
export function readStory(path: string, story: CommitStory | null): { kind: "gone" } | { kind: "moved"; path: string } | { kind: "unclear" } {
  const f = story?.file
  if (!f) return { kind: "unclear" }
  if (f.status === "renamed" && f.previous === path && f.filename !== path) return { kind: "moved", path: f.filename }
  if (f.status === "removed" && f.filename === path) return { kind: "gone" }
  return { kind: "unclear" }
}

/** Three or more and at least half of the site's articles, or ten, gone at once: ask a person first. */
export function tooManyAtOnce(gone: number, published: number): boolean {
  return gone >= 10 || (gone >= 3 && gone * 2 >= published)
}

/**
 * The "many at once" question after a check. `read` are the articles this check looked at: a
 * waiting article it didn't look at keeps waiting, one that is back leaves the question.
 */
export function askFirst(o: { gone: string[]; read: string[]; published: number; pending: string[]; confirmed: boolean }): {
  ask: string[]
  remove: string[]
  pending: string[]
} {
  if (o.confirmed) return { ask: [], remove: o.gone, pending: o.pending.filter((id) => !o.read.includes(id)) }
  const waiting = o.pending.filter((id) => !o.read.includes(id))
  const many = tooManyAtOnce(new Set([...waiting, ...o.gone]).size, o.published)
  const ask = many ? o.gone : o.gone.filter((id) => o.pending.includes(id))
  return { ask, remove: o.gone.filter((id) => !ask.includes(id)), pending: [...waiting, ...ask] }
}

export const sameIds = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x))

/** Is the post switched off in its front matter? `field` is the site's draft (or published) switch. */
export function isHidden(data: Record<string, unknown>, field: { name: string; invert: boolean } | null | undefined): boolean {
  if (!field) return false
  const v = data[field.name]
  const on = v === true || (typeof v === "string" && /^(true|yes|on)$/i.test(v.trim()))
  const off = v === false || (typeof v === "string" && /^(false|no|off)$/i.test(v.trim()))
  return field.invert ? off : on
}

export type PostAnswer = { found: true; status: string | null } | { found: false }

/** A WordPress post's status in our words; null = something we don't act on. */
export function decidePost(a: PostAnswer): "live" | "gone" | "hidden" | null {
  if (!a.found) return "gone"
  switch ((a.status ?? "").toLowerCase()) {
    case "publish":
    case "published":
      return "live"
    case "trash":
    case "trashed":
      return "gone"
    case "draft":
    case "pending":
    case "private":
    case "auto-draft":
      return "hidden"
    default:
      return null
  }
}

/** Zernio's "not found" must come twice, ten minutes apart. */
export function confirmedMiss(misses: number, firstMissAt: string | null, now: number): boolean {
  return misses >= 1 && firstMissAt !== null && now - Date.parse(firstMissAt) >= 10 * 60_000
}

/** Does a text link to this address? "/blog/one" isn't "/blog/one-more". */
export function linksTo(text: string, url: string): boolean {
  const key = url.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/+$/, "")
  // A bare domain would match every link to the site.
  if (!key.includes("/")) return false
  const t = text.toLowerCase()
  for (let at = t.indexOf(key); at >= 0; at = t.indexOf(key, at + 1)) {
    if (/^\/?(?:$|[^a-z0-9\-_/%])/.test(t.slice(at + key.length, at + key.length + 2))) return true
  }
  return false
}
