// Evaluation harness (D234: the production v2 engine).  npm run eval [-- --deterministic-only] [--case=<id>] [--upload]
//
// Every case in eval/cases.json goes through the same modules as the analyze function: the release rules
// (eval/rules-v2.ts, an offline copy of the rulebook migrations), buildContext, selectRules and evaluate().
//   --deterministic-only  no AI provider: evaluate() runs with no model output (the deterministic checks only).
//                         Fully offline and free; this is the quality-gate mode.
//   (default)             the provider chain (Gemini → OpenAI) via eval/live.ts — REAL, BILLED requests; run only
//                         with the owner's approval and a bounded budget.
// Scoring: an expected rule is a hit when any finding cites that rule code; codes that are not expected are false
// alarms. Results: eval/results/latest.json (+ a timestamped copy). --upload (service role) inserts a row into
// public.eval_runs for the admin page.
// --offline is accepted for compatibility: the rules are always read from the local files.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { evaluate, type MergedFinding } from "../supabase/functions/_shared/pipeline/evaluate.ts";
import { buildContext, extractTexts } from "../supabase/functions/_shared/pipeline/context.ts";
import { PROMPT_VERSION } from "../supabase/functions/_shared/pipeline/schema.ts";
import { primaryModel } from "../supabase/functions/_shared/providers/index.ts";
import type { SubmissionData, TranscriptSegment } from "../supabase/functions/_shared/types.ts";
import { loadEnv } from "./lib.ts";
import { analyzeLive, PACKS } from "./live.ts";
import { releaseRules } from "./rules-v2.ts";

interface Case {
  id: string;
  title: string;
  submission: Partial<SubmissionData>;
  segments: TranscriptSegment[];
  expected: { rule: string; t: number | null }[];
}

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const detOnly = args.includes("--deterministic-only");
const only = args.find((a) => a.startsWith("--case="))?.slice(7);
const upload = args.includes("--upload");
const env = loadEnv();

const { cases } = JSON.parse(fs.readFileSync(path.join(here, "cases.json"), "utf8")) as { cases: Case[] };
const rules = releaseRules();

/** The deterministic path of analyze: no model output, every check that does not need a model. */
function deterministic(sub: SubmissionData, segments: TranscriptSegment[]): MergedFinding[] {
  const ctx = buildContext({ submission: sub, promotion: null, product: null, orgSettings: null, packs: PACKS, orgPacks: [] });
  return evaluate({
    ctx, rules, texts: extractTexts(sub, segments, []),
    legacy: { submission: sub, segments, onScreen: [], audioMode: segments.length ? "speech" : null },
    model: null, modelStatus: "failed",
    media: { transcriptionFailed: false, framesTotal: 0, framesAnalyzed: 0, batchesFailed: 0, duration: sub.duration_seconds ?? null, frameTimes: [] },
  }).findings;
}

type RuleStats = { hits: number; misses: number; falseAlarms: number; tErrors: number[] };
const perRule: Record<string, RuleStats> = {};
const stats = (code: string) => (perRule[code] ??= { hits: 0, misses: 0, falseAlarms: 0, tErrors: [] });
const caseResults: unknown[] = [];
let totalCost = 0;
let unpriced = 0;
let totalMs = 0;
let model: string | null = null;

for (const c of cases.filter((x) => !only || x.id === only)) {
  const sub = {
    id: c.id, is_demo: false, kind: "video", caption: "", platform: "snapchat", product_category: "other",
    is_paid_ad: false, has_written_contract: false, ai_used: false, status: "analyzing", progress: 0, current_step: "llm",
    ...c.submission,
  } as SubmissionData;
  const t0 = Date.now();
  let findings: MergedFinding[] = [];
  let cost: number | null = 0;
  let error: string | null = null;
  if (detOnly) {
    findings = deterministic(sub, c.segments);
  } else {
    try {
      const live = await analyzeLive(env, { submission: sub, segments: c.segments, frames: [] });
      findings = live.result.findings;
      cost = live.cost;
      model = live.analysis.model;
    } catch (e) {
      error = (e as Error).message.slice(0, 200);
      findings = deterministic(sub, c.segments);
    }
  }
  const ms = Date.now() - t0;
  totalMs += ms;
  if (cost === null) unpriced++; // unknown price: reported, never counted as $0
  else totalCost += cost;

  const got = new Map<string, MergedFinding[]>();
  for (const f of findings) got.set(f.rule_code, [...(got.get(f.rule_code) ?? []), f]);
  const expectedCodes = new Set(c.expected.map((e) => e.rule));
  const outcome: Record<string, string> = {};
  for (const e of c.expected) {
    const s = stats(e.rule);
    const fs_ = got.get(e.rule);
    if (fs_?.length) {
      s.hits++;
      outcome[e.rule] = "hit";
      if (e.t !== null) {
        const timed = fs_.map((f) => f.evidence?.t_start ?? null).filter((t): t is number => t !== null);
        if (timed.length) s.tErrors.push(Math.min(...timed.map((t) => Math.abs(t - e.t!))));
      }
    } else {
      s.misses++;
      outcome[e.rule] = "miss";
    }
  }
  for (const code of got.keys()) {
    if (!expectedCodes.has(code)) {
      stats(code).falseAlarms++;
      outcome[code] = "false_alarm";
    }
  }
  const ok = Object.values(outcome).every((o) => o === "hit");
  console.log(`${ok ? "✓" : "✗"} ${c.id.padEnd(20)} ${String(ms).padStart(6)} ms  ${cost === null ? "$?" : `$${cost.toFixed(4)}`}  ${JSON.stringify(outcome)}${error ? `  ERROR ${error}` : ""}`);
  caseResults.push({
    id: c.id, title: c.title, ms, cost_usd: cost, outcome, error,
    findings: findings.map((f) => ({ rule: f.rule_code, severity: f.severity, t: f.evidence?.t_start ?? null, source: f.source, confidence: f.confidence, evidence: f.evidence?.quote ?? null, evidence_status: f.evidence_status })),
  });
}

const rows = Object.entries(perRule)
  .filter(([, s]) => s.hits + s.misses + s.falseAlarms > 0)
  .map(([rule, s]) => ({
    rule,
    hits: s.hits,
    misses: s.misses,
    false_alarms: s.falseAlarms,
    recall: s.hits + s.misses ? s.hits / (s.hits + s.misses) : null,
    precision: s.hits + s.falseAlarms ? s.hits / (s.hits + s.falseAlarms) : null,
    mean_t_error_s: s.tErrors.length ? s.tErrors.reduce((a, b) => a + b, 0) / s.tErrors.length : null,
  }));
const tot = rows.reduce((a, r) => ({ h: a.h + r.hits, m: a.m + r.misses, f: a.f + r.false_alarms }), { h: 0, m: 0, f: 0 });
const n = caseResults.length;
// Rules the deterministic engine can check at all (D188); CNT-* and MAW-02 need the model or a document review.
const CAPABLE = new Set(["MAW-01", "MAW-03", "MAW-04", "COM-01", "AI-01"]);
const cap = Object.entries(perRule).filter(([c]) => CAPABLE.has(c)).map(([, r]) => r);
const capH = cap.reduce((a, r) => a + r.hits, 0);
const capM = cap.reduce((a, r) => a + r.misses, 0);
const summary = {
  cases: n,
  mode: detOnly ? "deterministic-only" : "provider-chain+engine",
  engine: "v2 evaluate()",
  recall: tot.h / Math.max(1, tot.h + tot.m),
  precision: tot.h / Math.max(1, tot.h + tot.f),
  hits: tot.h,
  misses: tot.m,
  false_alarms: tot.f,
  avg_ms_per_case: Math.round(totalMs / Math.max(1, n)),
  total_cost_usd: totalCost,
  unpriced_cases: unpriced,
  deterministic_capable: { rules: [...CAPABLE], hits: capH, misses: capM, recall: capH / Math.max(1, capH + capM) },
};

console.log("\nPer rule:");
console.table(rows.map((r) => ({ ...r, recall: r.recall?.toFixed(2), precision: r.precision?.toFixed(2), mean_t_error_s: r.mean_t_error_s?.toFixed(1) })));
console.log("Summary:", summary);

const llmModel = detOnly ? null : model ?? primaryModel(env)?.model ?? null;
const result = { at: new Date().toISOString(), llm_model: llmModel, prompt_version: PROMPT_VERSION, summary, per_rule: rows, cases: caseResults };
const outDir = path.join(here, "results");
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "latest.json"), JSON.stringify(result, null, 2));
fs.writeFileSync(path.join(outDir, `eval-${result.at.replace(/[:.]/g, "-")}.json`), JSON.stringify(result, null, 2));

if (upload) {
  const url = env("SUPABASE_URL") ?? env("VITE_SUPABASE_URL");
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) {
    console.warn("--upload skipped: SUPABASE_SERVICE_ROLE_KEY not set");
  } else {
    const res = await fetch(`${url}/rest/v1/eval_runs`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify({ label: `eval ${result.at}`, llm_model: llmModel, prompt_version: PROMPT_VERSION, mode: "text", summary, per_rule: rows, cases: caseResults }),
    });
    console.log(res.ok ? "uploaded to eval_runs" : `upload failed: ${res.status} ${await res.text()}`);
  }
}
