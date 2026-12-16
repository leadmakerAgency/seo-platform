/**
 * Finds tracked keywords in text (docs/plans/keyword-placement/00-plan.md, section 2). Used by the
 * article editor in the browser and by the site reader on the server, so both always agree.
 *
 * - exact: the keyword's words together and in order. Case, accents, punctuation, possessives and
 *   plurals don't matter; "e-mail" = "email" = "e mail". Never across a sentence end.
 * - close: every important word of the keyword in one sentence, any order, with -ing/-ed forms
 *   (English). Small words ("near", "me", "in") don't count.
 *
 * Callers pass one block of text at a time (a paragraph, a heading, a list item), so a match can
 * never cross a block. Offsets are positions in the original text.
 */

export type MatchLevel = "exact" | "close"

export type KeywordInput = { id: string; phrase: string }

export type CompiledKeyword = {
  id: string
  phrase: string
  /** The phrase's words, cleaned (plurals folded). */
  words: string[]
  /** Stems of the important words (no small words, no repeats). Empty = exact matches only. */
  stems: string[]
}

export type Match = {
  id: string
  level: MatchLevel
  start: number
  end: number
  /** The matched words themselves: the whole span for exact, each word for close. */
  parts: { start: number; end: number }[]
}

type Token = {
  word: string
  stem: string
  start: number
  end: number
  /** Sentence number inside the block. */
  sentence: number
  /** With the word before it, when a hyphen joins them: "SR-22" is also "sr22". */
  joined: string | null
}

/** Close matches need their words within this many words of each other (walls of text have no full stops). */
const CLOSE_WINDOW = 30

const SMALL_WORDS: Record<string, string> = {
  en: "a an the and or of to in on at by for from with near me my your our we us you is are be best top nearby closest around",
  es: "el la los las un una unos unas y o de del a al en por para con cerca mi mis tu su es mejor mejores",
  pt: "o a os as um uma e ou de do da dos das em no na nos nas por para com perto mim meu seu melhor melhores",
  fr: "le la les un une des et ou de du a au aux en dans par pour avec pres moi mon votre meilleur meilleurs",
  de: "der die das den dem ein eine einer einen und oder von zu zum zur in im am an auf bei fur mit nahe mich mein beste besten",
  it: "il lo la i gli le un uno una e o di del della dei a al in nel nella per con vicino me mio migliore migliori",
  nl: "de het een en of van te in op aan bij voor met dichtbij mij mijn beste",
  af: "die n en of van te in op aan by vir met naby my beste",
}
const smallSets = new Map<string, Set<string>>()
function smallWords(lang: string): Set<string> {
  let set = smallSets.get(lang)
  if (!set) {
    set = new Set((SMALL_WORDS[lang] ?? SMALL_WORDS.en).split(" ").map((w) => foldPlural(w, lang)))
    smallSets.set(lang, set)
  }
  return set
}

/** Words ending in -s that aren't plurals (or whose singular means something else). */
const NOT_PLURAL = new Set(
  "news texas kansas arkansas illinois vegas angeles orleans dallas series species lens always this his has was does goes yes us plus gas bus christmas analysis basis crisis diabetes business fitness glass class address process access wellness massachusetts".split(" "),
)
/** Plurals the rules below would miss. */
const IRREGULAR: Record<string, string> = {
  menus: "menu",
  gurus: "guru",
  buses: "bus",
  bonuses: "bonus",
  campuses: "campus",
  viruses: "virus",
  children: "child",
  men: "man",
  women: "woman",
  people: "person",
  wives: "wife",
  lives: "life",
  knives: "knife",
}
/** Full stops after these don't end a sentence. */
const ABBREVIATIONS = new Set("st mr mrs ms dr prof inc ltd co corp jr sr vs etc no ave blvd rd dept est fig approx ft mt".split(" "))

const baseLang = (lang: string | null | undefined) => (lang ?? "en").toLowerCase().split(/[-_]/)[0] || "en"

/** The singular-like form both sides are compared in. Not a dictionary word ("cookie" → "cooky"). */
export function foldPlural(word: string, lang = "en"): string {
  if (word.length <= 3 || /\d/.test(word) || NOT_PLURAL.has(word)) return word
  if (lang !== "en") return word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word
  if (Object.hasOwn(IRREGULAR, word)) return IRREGULAR[word]
  let w = word
  if (/(?:ss|sh|ch|x|zz)es$/.test(w)) w = w.slice(0, -2)
  else if (w.endsWith("s") && !/(?:ss|us|is)$/.test(w)) w = w.slice(0, -1)
  // "cache" meets "caches", "niche" meets "niches".
  if (/(?:ss|sh|ch|x|zz)e$/.test(w)) w = w.slice(0, -1)
  if (w.length > 3 && w.endsWith("ie")) w = `${w.slice(0, -2)}y`
  return w
}

/** A looser form for close matches: "insured", "insuring" and "insure" meet. English only. */
export function stemWord(word: string, lang = "en"): string {
  const w = foldPlural(word, lang)
  if (lang !== "en" || /\d/.test(w)) return w
  let s = w
  if (w.length > 5 && w.endsWith("ing")) s = w.slice(0, -3)
  else if (w.length > 4 && w.endsWith("ed") && !w.endsWith("eed")) s = w.slice(0, -2)
  if (s !== w) {
    if (s.length < 3 || !/[aeiouy]/.test(s)) return w
    if (/([bdfgmnprt])\1$/.test(s)) s = s.slice(0, -1)
    // Short words keep their e, so "mining" meets "mine" and never "min" ("5 min read").
    else if (/^[^aeiou][aeiou][^aeiouwxy]$/.test(s)) s += "e"
  }
  return s.length > 4 && s.endsWith("e") ? s.slice(0, -1) : s
}

const cleanWord = (raw: string) =>
  raw
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .replace(/[’‘ʼ`]/g, "'")
    .toLowerCase()
    .replace(/'s$/, "")
    .replace(/'/g, "")
    .replace(/ß/g, "ss")

/** Web addresses and emails are blanked out (same length, so offsets stay right). */
const ADDRESS =
  /\bhttps?:\/\/\S+|\bwww\.\S+|\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|info|biz|agency|io)(?:\.[a-z]{2})?\b(?:\/\S*)?/gi

const WORD = /[\p{L}\p{N}][\p{L}\p{N}\p{M}]*(?:['’‘ʼ][\p{L}\p{M}]+)*|&/gu

function tokenize(original: string, lang: string): Token[] {
  const text = original.replace(ADDRESS, (m) => " ".repeat(m.length))
  const out: Token[] = []
  let sentence = 0
  let last = 0
  for (const m of text.matchAll(WORD)) {
    const start = m.index
    const end = start + m[0].length
    const gap = text.slice(last, start)
    const prev = out[out.length - 1]
    if (prev && endsSentence(gap, prev.word, text.slice(start, start + 2))) sentence++
    const word = m[0] === "&" ? "and" : cleanWord(m[0])
    last = end
    if (!word) continue
    const folded = foldPlural(word, lang)
    out.push({
      word: folded,
      stem: stemWord(word, lang),
      start,
      end,
      sentence,
      joined: prev && /^[-‐‑]$/.test(gap) ? prev.word + folded : null,
    })
  }
  return out
}

function endsSentence(gap: string, previous: string, next: string): boolean {
  if (/[!?…]\s|[!?…]$|\n/.test(gap)) return true
  if (!/\.["'”’)\]]*\s/.test(gap)) return false
  if (previous.length === 1 || ABBREVIATIONS.has(previous)) return false
  return /^["'“‘(]?[\p{Lu}\p{N}]/u.test(next)
}

/** Prepares keywords for `findKeywords`. Blank phrases are dropped. */
export function compileKeywords(keywords: KeywordInput[], lang?: string | null): CompiledKeyword[] {
  const l = baseLang(lang)
  const small = smallWords(l)
  const out: CompiledKeyword[] = []
  for (const k of keywords) {
    const raw = tokenize(k.phrase, l)
    if (!raw.length) continue
    const important = raw.filter((t) => !small.has(t.word))
    out.push({
      id: k.id,
      phrase: k.phrase,
      words: raw.map((t) => t.word),
      stems: [...new Set(important.map((t) => t.stem))],
    })
  }
  return out
}

/**
 * How many text words, from `i`, the keyword takes up (0 = no match). Words may be written
 * joined or split: "email" / "e-mail", "401k" / "401(k)".
 */
function exactLength(tokens: Token[], i: number, words: string[]): number {
  let t = i
  let k = 0
  while (k < words.length) {
    const tok = tokens[t]
    if (!tok || tok.sentence !== tokens[i].sentence) return 0
    if (tok.word === words[k]) {
      t++
      k++
      continue
    }
    const next = tokens[t + 1]
    if (next && next.sentence === tok.sentence && tok.word + next.word === words[k]) {
      t += 2
      k++
      continue
    }
    if (k + 1 < words.length && words[k] + words[k + 1] === tok.word) {
      t++
      k += 2
      continue
    }
    return 0
  }
  return t - i
}

/** The tightest run of words in one sentence holding every stem, as token indexes, or null. */
function closeSpan(tokens: Token[], from: number, to: number, stems: string[]): number[] | null {
  const need = new Set(stems)
  const lastSeen = new Map<string, number>()
  let best: number[] | null = null
  let bestSize = CLOSE_WINDOW + 1
  for (let i = from; i < to; i++) {
    const t = tokens[i]
    const s = need.has(t.stem) ? t.stem : t.joined !== null && need.has(t.joined) ? t.joined : null
    if (s === null) continue
    lastSeen.set(s, i)
    if (lastSeen.size < need.size) continue
    const at = [...lastSeen.values()].sort((a, b) => a - b)
    const size = at[at.length - 1] - at[0] + 1
    if (size < bestSize) {
      best = at
      bestSize = size
    }
  }
  return best
}

/**
 * Every match of every keyword in one block of text. Exact matches don't overlap each other for
 * the same keyword; a close match is reported once per sentence, and only when that sentence has
 * no exact match of the keyword.
 */
export function findKeywords(text: string, keywords: CompiledKeyword[], lang?: string | null): Match[] {
  if (!text || !keywords.length) return []
  const tokens = tokenize(text, baseLang(lang))
  if (!tokens.length) return []

  const sentences: [number, number][] = []
  for (let i = 0; i < tokens.length; i++) {
    const s = sentences[sentences.length - 1]
    if (s && tokens[s[0]].sentence === tokens[i].sentence) s[1] = i + 1
    else sentences.push([i, i + 1])
  }
  const stemsHere = new Set(tokens.flatMap((t) => (t.joined === null ? [t.stem] : [t.stem, t.joined])))

  const out: Match[] = []
  for (const k of keywords) {
    const exactIn = new Set<number>()
    for (let i = 0; i < tokens.length; ) {
      const n = exactLength(tokens, i, k.words)
      if (!n) {
        i++
        continue
      }
      const start = tokens[i].start
      const end = tokens[i + n - 1].end
      out.push({ id: k.id, level: "exact", start, end, parts: [{ start, end }] })
      exactIn.add(tokens[i].sentence)
      i += n
    }
    if (!k.stems.length || !k.stems.every((s) => stemsHere.has(s))) continue
    for (const [from, to] of sentences) {
      if (exactIn.has(tokens[from].sentence)) continue
      const at = closeSpan(tokens, from, to, k.stems)
      if (!at) continue
      // "SR-22" found as "sr22" is marked whole.
      const whole = (i: number) => (k.stems.includes(tokens[i].stem) ? tokens[i].start : tokens[i - 1].start)
      out.push({
        id: k.id,
        level: "close",
        start: whole(at[0]),
        end: tokens[at[at.length - 1]].end,
        parts: at.map((i) => ({ start: whole(i), end: tokens[i].end })),
      })
    }
  }
  return out.sort((a, b) => a.start - b.start || b.end - a.end)
}

/** Words in a text, counted the way the matcher reads it. */
export function countWords(text: string): number {
  return text.match(WORD)?.length ?? 0
}

/** The match in its surroundings, at most `max` characters, cut at words. */
export function quoteAround(text: string, start: number, end: number, max = 160): string {
  const room = Math.max(0, max - (end - start))
  let from = Math.max(0, start - Math.floor(room / 2))
  let to = Math.min(text.length, end + (room - (start - from)))
  if (from > 0) {
    const space = text.indexOf(" ", from)
    if (space >= 0 && space < start) from = space + 1
  }
  if (to < text.length) {
    const space = text.lastIndexOf(" ", to)
    if (space > end) to = space
  }
  const body = text.slice(from, to).replace(/\s+/g, " ").trim()
  return `${from > 0 ? "… " : ""}${body}${to < text.length ? " …" : ""}`
}
