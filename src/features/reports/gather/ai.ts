import "server-only"

import type { AiSection } from "../types"
import { type Db, type MonthRange, phoenixDay, round } from "./shared"

const MODEL_LABELS: Record<string, string> = {
  chatgpt: "ChatGPT",
  gemini: "Gemini",
  ai_overview: "Google AI Overviews",
  ai_mode: "Google AI Mode",
  claude: "Claude",
  perplexity: "Perplexity",
}

type Rec = Record<string, unknown>
const num = (v: unknown): number | null => (v === null || v === undefined || v === "" ? null : Number(v))

/** AI answers for the month and the month before, from the AI visibility checks (aiv_* reads). */
export async function gatherAi(db: Db, clientId: string, r: MonthRange): Promise<AiSection> {
  const empty: AiSection = {
    state: "no_data",
    note: null,
    answers: 0,
    visibility: null,
    prevVisibility: null,
    position: null,
    byModel: [],
    questions: [],
    sources: [],
    fixes: [],
  }

  const [project, fixesRes] = await Promise.all([
    db.from("aiv_projects").select("client_id").eq("client_id", clientId).maybeSingle(),
    db
      .from("aiv_actions")
      .select("title, done_at")
      .eq("client_id", clientId)
      .gte("done_at", r.startTs)
      .lt("done_at", r.endTs)
      .order("done_at"),
  ])
  const fixes = (fixesRes.data ?? []).map((f) => ({ title: f.title.slice(0, 200), doneOn: phoenixDay(f.done_at!) }))
  if (!project.data) {
    return { ...empty, state: "not_connected", note: "AI visibility isn't set up for this client yet.", fixes }
  }

  const cur = { from: r.from, to: r.to }
  const prev = { from: r.prev.from, to: r.prev.to }
  const [overview, prevOverview, matrix, prevMatrix, prompts, sources] = await Promise.all([
    db.rpc("aiv_overview", { p_client_id: clientId, f: cur as never }),
    db.rpc("aiv_overview", { p_client_id: clientId, f: prev as never }),
    db.rpc("aiv_matrix", { p_client_id: clientId, f: cur as never, p_rows: "model", p_cols: "own" }),
    db.rpc("aiv_matrix", { p_client_id: clientId, f: prev as never, p_rows: "model", p_cols: "own" }),
    db.rpc("aiv_prompt_table", { p_client_id: clientId, f: cur as never }),
    db.rpc("aiv_sources_domains", { p_client_id: clientId, f: cur as never, p_limit: 8, p_offset: 0 }),
  ])
  if (overview.error) throw new Error(`Could not read AI visibility: ${overview.error.message}`)

  const o = (overview.data ?? {}) as Rec
  const answers = Number(o.answers ?? 0)
  if (!answers) return { ...empty, note: "No AI visibility checks ran this month.", fixes }

  const own = ((o.brands as Rec[] | null) ?? []).find((b) => b.is_own)
  const prevOwn = (((prevOverview.data ?? {}) as Rec).brands as Rec[] | null)?.find((b) => b.is_own)
  const prevByModel = new Map(((prevMatrix.data ?? []) as Rec[]).map((m) => [String(m.row_key), num(m.visibility)]))
  const byModel = ((matrix.data ?? []) as Rec[])
    .map((m) => ({
      model: String(m.row_key),
      label: MODEL_LABELS[String(m.row_key)] ?? String(m.row_key),
      visibility: num(m.visibility),
      prev: prevByModel.get(String(m.row_key)) ?? null,
    }))
    .sort((a, b) => (b.visibility ?? -1) - (a.visibility ?? -1))

  const promptRows = (prompts.data ?? []) as Rec[]
  const ids = promptRows.map((p) => String(p.prompt_id))
  const { data: texts } = ids.length
    ? await db.from("aiv_prompts").select("id, text").in("id", ids)
    : { data: [] as { id: string; text: string }[] }
  const textOf = new Map((texts ?? []).map((t) => [t.id, t.text]))
  const questions = promptRows
    .map((p) => ({
      text: (textOf.get(String(p.prompt_id)) ?? "").slice(0, 300),
      answers: Number(p.answers ?? 0),
      visibility: num(p.visibility),
    }))
    .filter((q) => q.text)
    .sort((a, b) => (b.visibility ?? -1) - (a.visibility ?? -1) || b.answers - a.answers)
    .slice(0, 12)

  const s = (sources.data ?? {}) as Rec
  return {
    state: "ok",
    note: null,
    answers,
    visibility: own ? num(own.visibility) : null,
    prevVisibility: prevOwn ? num(prevOwn.visibility) : null,
    position: own ? round(num(own.position), 1) : null,
    byModel,
    questions,
    sources: ((s.rows as Rec[] | null) ?? []).map((d) => ({
      domain: String(d.domain).slice(0, 200),
      citedPct: num(d.cited_pct),
      isOwn: Boolean(d.is_own),
    })),
    fixes,
  }
}
