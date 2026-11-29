// LIVE AI verification harness (AI stream, 2026-11-29). The ONLY sanctioned way to make paid Gemini/OpenAI calls
// (POLISH_CONTRACTS §7). It runs the 16 mandatory live cases plus 5 feature checks through the production provider
// chain (providers/*), the v2 engine (evaluate) and the real adapters, with every provider request going through one
// budget controller:
//   - hard caps: total estimated USD (default 5.00), request count (default 60), output tokens per request (8192);
//   - before each request the WORST-CASE cost (input estimate + full output cap at list price; unknown price = the
//     most expensive known price) must fit in the remaining budget, otherwise the run stops before the call;
//   - after each request the real usage is priced; spend above the worst case, a billed answer without usage, or
//     three unexpected provider failures in a row stop the run at once;
//   - every attempt (LIVE, INJECTED or MOCK) is recorded with provider, model, duration, tokens and cost
//     (null when the price is unknown) in backend/eval/results/live/ (git-ignored).
// Synthetic or authorised sample ads only (eval/cases.json, eval/synthetic-ar.json, tests/fixtures/synthetic).
// No database, no Supabase project: nothing here talks to *.supabase.co.
//
//   npm --workspace backend exec tsx eval/live-verify.ts -- --dry-run          # no network, MOCK answers, plan only
//   npm --workspace backend exec tsx eval/live-verify.ts -- --max-usd=5 --max-requests=60
//   options: --only=L01,L08  --max-output-tokens=8192
// Keys are read from backend/supabase/functions/.env inside this process and never printed.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI, type GenerateContentParameters, type GenerateContentResponse } from "@google/genai";
import { loadEnv } from "./lib.ts";
import { releaseRules } from "./rules-v2.ts";
import { PACKS } from "./live.ts";
import { ProviderChain } from "../supabase/functions/_shared/providers/chain.ts";
import { CircuitBreaker } from "../supabase/functions/_shared/providers/breaker.ts";
import { GeminiAdapter, probeGemini } from "../supabase/functions/_shared/providers/gemini.ts";
import { OpenAIAdapter, OpenAITranscriber, probeOpenAI } from "../supabase/functions/_shared/providers/openai.ts";
import { ChainAnalysisEngine } from "../supabase/functions/_shared/providers/analysis.ts";
import { aiChain, providerConfig } from "../supabase/functions/_shared/providers/index.ts";
import { Ledger } from "../supabase/functions/_shared/providers/ledger.ts";
import { ProviderError, type ProviderAdapter } from "../supabase/functions/_shared/providers/types.ts";
import { classifyProviderError } from "../supabase/functions/_shared/providers/errors.ts";
import { AUDIO_PRICES_PER_MIN, audioCost, priceOf, TEXT_PRICES, textCost } from "../supabase/functions/_shared/pipeline/cost.ts";
import { evaluate, type MergedFinding } from "../supabase/functions/_shared/pipeline/evaluate.ts";
import { buildContext, extractTexts } from "../supabase/functions/_shared/pipeline/context.ts";
import { ocrToOnScreen } from "../supabase/functions/_shared/pipeline/schema-v2.ts";
import { quoteFound } from "../supabase/functions/_shared/pipeline/grounding.ts";
import { scrubCitations } from "../supabase/functions/_shared/pipeline/citations.ts";
import { selectRules } from "../supabase/functions/_shared/rules/applicability.ts";
import { internalRuleRows } from "../supabase/functions/_shared/rules/internal.ts";
import { DRAFT_SCHEMA, cleanDrafts } from "../supabase/functions/_shared/rules/internal.ts";
import { reserve, settle } from "../supabase/functions/_shared/usage.ts";
import { ASK_INSTRUCTIONS, groundedAnswer } from "../supabase/functions/_shared/ask.ts";
import { FIX_INSTRUCTIONS, FIX_SCHEMA, buildFixPrompt, validateFixOutput, type FixInput } from "../supabase/functions/_shared/fix.ts";
import { STUDIO_INSTRUCTIONS, STUDIO_SCHEMA, buildStudioPrompt, normalizeBrief, validateScript } from "../supabase/functions/_shared/studio.ts";
import type { SubmissionData, TokenUsage, TranscriptSegment } from "../supabase/functions/_shared/types.ts";
import { runTranscription } from "../supabase/functions/_shared/pipeline/transcription.ts";
import type { AudioProbe } from "../supabase/functions/_shared/rules/speech.ts";

// ------------------------------------------------------------------------------------------------- options
const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (name: string, d: string) => args.find((a) => a.startsWith(`--${name}=`))?.split("=")[1] ?? d;
const DRY = args.includes("--dry-run");
const MAX_USD = Number(opt("max-usd", "5"));
const MAX_REQUESTS = Number(opt("max-requests", "60"));
const MAX_OUT = Number(opt("max-output-tokens", "8192"));
const ONLY = opt("only", "").split(",").filter(Boolean);
if (!(MAX_USD > 0 && MAX_USD <= 5)) throw new Error("--max-usd must be in (0, 5] (owner-approved budget)");
if (!(MAX_REQUESTS > 0 && MAX_REQUESTS <= 60)) throw new Error("--max-requests must be in (0, 60]");
if (!(MAX_OUT >= 512 && MAX_OUT <= 12_000)) throw new Error("--max-output-tokens must be in [512, 12000]");

const env = loadEnv();
const cfg = providerConfig(env);
const GEMINI_KEY = env("GEMINI_API_KEY")?.trim() ?? "";
const OPENAI_KEY = env("OPENAI_API_KEY")?.trim() ?? "";
const M = {
  gemini: cfg.gemini.model,
  geminiFallback: cfg.gemini.fallback_model ?? "gemini-3.1-flash-lite",
  openai: cfg.openai.model,
  whisper: cfg.openai.transcription_model,
};
if (!DRY && (!cfg.gemini.configured || !cfg.openai.configured)) throw new Error("Both GEMINI_API_KEY and OPENAI_API_KEY are needed for the live run");
if (/\.supabase\.co/i.test(env("SUPABASE_URL") ?? "")) console.log("note: SUPABASE_URL points at a hosted project; this harness never contacts it.");

// ------------------------------------------------------------------------------------------------- budget
type Mode = "LIVE" | "INJECTED" | "MOCK";
interface Attempt {
  seq: number; case: string; mode: Mode; provider: string; model: string; endpoint: string;
  started_at: string; duration_ms: number; http_status: number | null; outcome: "ok" | "error"; error_code: string | null;
  tokens: { input: number; output: number; cached: number; thinking: number } | null; audio_seconds: number | null;
  worst_case_usd: number; cost_usd: number | null; note?: string;
}
class BudgetStop extends Error {}

const KNOWN = Object.values(TEXT_PRICES);
const WORST_PRICE = { input: Math.max(...KNOWN.map((p) => p.input)), output: Math.max(...KNOWN.map((p) => p.output)) };
const WORST_PER_MIN = Math.max(...Object.values(AUDIO_PRICES_PER_MIN));

class Budget {
  spentWorst = 0; // conservative: actual cost, or the worst case when the actual cost is unknown
  spentActual = 0;
  unknownCost = 0;
  requests = 0;
  stopped: string | null = null;
  unexpectedFailures = 0;
  attempts: Attempt[] = [];
  currentCase = "";

  price(model: string) {
    const p = priceOf(model);
    return p ? { input: p.audioInput && p.audioInput > p.input ? p.audioInput : p.input, output: p.output } : WORST_PRICE;
  }

  /** Before a real request: refuse (and stop the run) if the worst case could cross the caps. */
  admit(worst: number) {
    if (this.stopped) throw new BudgetStop(this.stopped);
    if (this.requests + 1 > MAX_REQUESTS) this.stop(`request cap reached (${MAX_REQUESTS})`);
    if (PRIOR_USD + this.spentWorst + worst > MAX_USD) this.stop(`next request's worst case $${worst.toFixed(4)} would cross the $${MAX_USD} cap (earlier runs $${PRIOR_USD.toFixed(4)} + this run ≤ $${this.spentWorst.toFixed(4)})`);
    this.requests++;
  }

  stop(reason: string): never {
    this.stopped ??= reason;
    console.log(`\n!!! BUDGET STOP: ${reason}`);
    throw new BudgetStop(reason);
  }

  record(a: Omit<Attempt, "seq" | "case">, expectFailure = false) {
    const entry: Attempt = { seq: this.attempts.length + 1, case: this.currentCase, ...a };
    this.attempts.push(entry);
    if (a.mode !== "LIVE") return entry;
    if (a.cost_usd === null && a.outcome === "ok") { this.unknownCost++; this.spentWorst += a.worst_case_usd; }
    else if (a.cost_usd !== null) { this.spentActual += a.cost_usd; this.spentWorst += a.cost_usd; }
    console.log(`    [${entry.seq}] ${a.mode} ${a.provider}:${a.model} ${a.endpoint} ${a.outcome}${a.error_code ? `(${a.error_code})` : ""} ${a.duration_ms} ms` +
      ` tokens=${a.tokens ? `${a.tokens.input}/${a.tokens.output}` : "-"} cost=${a.cost_usd === null ? "null" : `$${a.cost_usd.toFixed(5)}`} (worst $${a.worst_case_usd.toFixed(4)})`);
    if (a.outcome === "error" && !expectFailure) {
      if (++this.unexpectedFailures >= 3) this.stopped ??= "three unexpected provider failures in a row";
    } else if (a.outcome === "ok") this.unexpectedFailures = 0;
    if (a.cost_usd !== null && a.cost_usd > a.worst_case_usd + 1e-9) this.stopped ??= `unexpected spend: $${a.cost_usd} above the worst case $${a.worst_case_usd}`;
    return entry;
  }
}
const budget = new Budget();

/**
 * VIDEO stream (2026-11-29): the owner's US$5 is a TOTAL across every live run, so spend already recorded in
 * results/live/ (earlier harness runs, and external-*.json records of paid runs made outside this process, e.g. the
 * isolated stack's analyze function) counts against the cap. Conservative totals are used (unknown cost = worst case).
 */
function priorSpend(): number {
  const dir = path.resolve(here, "results/live");
  if (!fs.existsSync(dir)) return 0;
  let total = 0;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".json") && !x.includes("-dry-"))) {
    let t: { conservative_cost_usd?: number; actual_cost_usd?: number } | undefined;
    try {
      t = (JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")) as { totals?: typeof t }).totals;
    } catch {
      throw new Error(`unreadable spend record ${f}: refusing to run without knowing the cumulative spend`);
    }
    total += Number(t?.conservative_cost_usd ?? t?.actual_cost_usd ?? 0) || 0;
  }
  return Number(total.toFixed(6));
}
const PRIOR_USD = priorSpend();
console.log(`cumulative live spend before this run: $${PRIOR_USD.toFixed(4)} of the $${MAX_USD} cap`);
if (!DRY && PRIOR_USD >= MAX_USD) throw new Error("the cumulative live budget is exhausted");

// ------------------------------------------------------------------------------------------------- transports
const textChars = (s: unknown): number => (typeof s === "string" ? s.length : 0);
/** Conservative token estimates (Arabic can be ~1 token per 1.5 chars; images and audio at generous fixed sizes). */
const estTextTokens = (chars: number) => Math.ceil(chars / 1.5) + 50;
const GEMINI_IMAGE_TOKENS = 1_500;
const GEMINI_AUDIO_TOKENS = 90 * 32; // at most 90 s at 32 tokens/s
const GEMINI_VIDEO_TOKENS = 90 * 300;
const OPENAI_IMAGE_TOKENS = 2_500;

const minimalAnalysis = JSON.stringify({ schema_version: 2, classification: { is_advertisement: "yes", language: "ar", detected_product_type: null }, signals: [], ocr: [], claims_detected: [], rule_results: [], findings: [] });

/** Real Gemini SDK call behind the budget (or a MOCK answer in --dry-run). */
function geminiLive(key: string, model: string, opts: { expectFailure?: boolean; label?: string } = {}) {
  const client = new GoogleGenAI({ apiKey: key, httpOptions: { retryOptions: { attempts: 1 } } as never });
  return async (req: GenerateContentParameters): Promise<GenerateContentResponse> => {
    const maxOut = Math.min(Number(req.config?.maxOutputTokens ?? 12_000), MAX_OUT);
    req = { ...req, config: { ...req.config, maxOutputTokens: maxOut } };
    let chars = textChars((req.config as { systemInstruction?: unknown })?.systemInstruction);
    let media = 0;
    let audio = false;
    for (const c of (req.contents ?? []) as { parts?: { text?: string; inlineData?: { mimeType?: string } }[] }[]) {
      for (const p of c.parts ?? []) {
        chars += textChars(p.text);
        const mime = p.inlineData?.mimeType ?? "";
        if (mime.startsWith("image/")) media += GEMINI_IMAGE_TOKENS;
        else if (mime.startsWith("audio/")) { media += GEMINI_AUDIO_TOKENS; audio = true; }
        else if (mime.startsWith("video/")) { media += GEMINI_VIDEO_TOKENS; audio = true; }
      }
    }
    const price = budget.price(model);
    // Thinking tokens are billed as output: the worst case allows twice the output cap.
    const worst = ((estTextTokens(chars) + media) * price.input + 2 * maxOut * price.output) / 1e6;
    budget.admit(DRY ? 0 : worst);
    const t0 = Date.now();
    const started = new Date().toISOString();
    if (DRY) {
      if (opts.expectFailure) {
        budget.record({ mode: "MOCK", provider: "gemini", model, endpoint: "generateContent", started_at: started, duration_ms: 0, http_status: 400, outcome: "error", error_code: "invalid_key", tokens: null, audio_seconds: null, worst_case_usd: worst, cost_usd: 0, note: opts.label }, true);
        throw Object.assign(new Error("API key not valid. Please pass a valid API key. API_KEY_INVALID (mock)"), { status: 400 });
      }
      budget.record({ mode: "MOCK", provider: "gemini", model, endpoint: "generateContent", started_at: started, duration_ms: 0, http_status: 200, outcome: "ok", error_code: null, tokens: null, audio_seconds: null, worst_case_usd: worst, cost_usd: 0, note: opts.label });
      const text = audio ? '{"segments":[{"start":0,"end":3,"text":"نص تجريبي","uncertain":false}],"requires_human_review":false}' : minimalAnalysis;
      return { candidates: [{ finishReason: "STOP", content: { parts: [{ text }] } }], usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1 } } as unknown as GenerateContentResponse;
    }
    try {
      const res = await client.models.generateContent(req);
      const u = res.usageMetadata;
      const usage: TokenUsage = {
        input_tokens: u?.promptTokenCount ?? 0, output_tokens: (u?.candidatesTokenCount ?? 0) + (u?.thoughtsTokenCount ?? 0),
        cached_input_tokens: u?.cachedContentTokenCount ?? 0, thinking_tokens: u?.thoughtsTokenCount ?? 0,
      };
      const cost = textCost(model, usage, undefined, new Date(), { audio });
      budget.record({ mode: "LIVE", provider: "gemini", model, endpoint: "generateContent", started_at: started, duration_ms: Date.now() - t0, http_status: 200, outcome: "ok", error_code: null,
        tokens: { input: usage.input_tokens, output: usage.output_tokens, cached: usage.cached_input_tokens ?? 0, thinking: usage.thinking_tokens ?? 0 }, audio_seconds: null, worst_case_usd: worst, cost_usd: cost, note: opts.label });
      if (!u) budget.stopped ??= "Gemini answered without usage metadata (unknown spend)";
      return res;
    } catch (e) {
      const status = typeof (e as { status?: unknown })?.status === "number" ? (e as { status: number }).status : null;
      const code = /invalid api key/i.test(String((e as Error)?.message)) ? "invalid_key" : classifyProviderError(status, String((e as Error)?.message ?? "")).code;
      // Error answers are not billed by Google.
      budget.record({ mode: "LIVE", provider: "gemini", model, endpoint: "generateContent", started_at: started, duration_ms: Date.now() - t0, http_status: status, outcome: "error", error_code: code, tokens: null, audio_seconds: null, worst_case_usd: worst, cost_usd: 0, note: opts.label }, opts.expectFailure);
      throw e;
    }
  };
}

/** Real OpenAI fetch behind the budget (Responses + audio transcriptions), or MOCK answers in --dry-run. */
function openaiLive(opts: { label?: string } = {}): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const transcription = url.endsWith("/audio/transcriptions");
    let model = "unknown";
    let worst = 0;
    let body = init?.body;
    if (transcription) {
      model = String((init?.body as FormData).get("model"));
      const perMin = AUDIO_PRICES_PER_MIN[model] ?? WORST_PER_MIN;
      worst = (90 / 60) * perMin;
    } else {
      const json = JSON.parse(String(init?.body)) as Record<string, unknown> & { input: { content: { type: string; text?: string }[] }[] };
      model = String(json.model);
      json.max_output_tokens = Math.min(Number(json.max_output_tokens ?? 12_000), MAX_OUT);
      let chars = textChars(json.instructions) + JSON.stringify((json.text as { format?: unknown })?.format ?? "").length;
      let images = 0;
      for (const m of json.input) for (const c of m.content) { chars += textChars(c.text); if (c.type === "input_image") images++; }
      const price = budget.price(model);
      worst = ((estTextTokens(chars) + images * OPENAI_IMAGE_TOKENS) * price.input + Number(json.max_output_tokens) * price.output) / 1e6;
      body = JSON.stringify(json);
    }
    budget.admit(DRY ? 0 : worst);
    const endpoint = transcription ? "audio/transcriptions" : "responses";
    const started = new Date().toISOString();
    const t0 = Date.now();
    if (DRY) {
      budget.record({ mode: "MOCK", provider: "openai", model, endpoint, started_at: started, duration_ms: 0, http_status: 200, outcome: "ok", error_code: null, tokens: null, audio_seconds: null, worst_case_usd: worst, cost_usd: 0, note: opts.label });
      const payload = transcription
        ? { text: "نص تجريبي", duration: 3, segments: [{ start: 0, end: 3, text: "نص تجريبي", avg_logprob: -0.1, no_speech_prob: 0.01 }] }
        : { status: "completed", output_text: minimalAnalysis, output: [], usage: { input_tokens: 1, output_tokens: 1 } };
      return new Response(JSON.stringify(payload), { status: 200, headers: { "content-type": "application/json" } });
    }
    let res: Response;
    try {
      res = await fetch(url, { ...init, body });
    } catch (e) {
      budget.record({ mode: "LIVE", provider: "openai", model, endpoint, started_at: started, duration_ms: Date.now() - t0, http_status: null, outcome: "error", error_code: "provider_down", tokens: null, audio_seconds: null, worst_case_usd: worst, cost_usd: 0, note: opts.label });
      throw e;
    }
    const text = await res.clone().text();
    if (!res.ok) {
      const code = classifyProviderError(res.status, text).code;
      budget.record({ mode: "LIVE", provider: "openai", model, endpoint, started_at: started, duration_ms: Date.now() - t0, http_status: res.status, outcome: "error", error_code: code, tokens: null, audio_seconds: null, worst_case_usd: worst, cost_usd: 0, note: opts.label });
      return res;
    }
    let data: { usage?: { input_tokens?: number; output_tokens?: number; input_tokens_details?: { cached_tokens?: number }; output_tokens_details?: { reasoning_tokens?: number } }; duration?: number } = {};
    try { data = JSON.parse(text); } catch { /* recorded below as unknown usage */ }
    if (transcription) {
      const seconds = Number(data.duration ?? NaN);
      const cost = Number.isFinite(seconds) ? audioCost(model, seconds) : null;
      budget.record({ mode: "LIVE", provider: "openai", model, endpoint, started_at: started, duration_ms: Date.now() - t0, http_status: res.status, outcome: "ok", error_code: null, tokens: null, audio_seconds: Number.isFinite(seconds) ? seconds : null, worst_case_usd: worst, cost_usd: cost, note: opts.label });
      if (!Number.isFinite(seconds)) budget.stopped ??= "transcription answered without a duration (unknown spend)";
    } else {
      const u = data.usage;
      const usage: TokenUsage = { input_tokens: u?.input_tokens ?? 0, output_tokens: u?.output_tokens ?? 0, cached_input_tokens: u?.input_tokens_details?.cached_tokens ?? 0, thinking_tokens: u?.output_tokens_details?.reasoning_tokens ?? 0 };
      const cost = textCost(model, usage);
      budget.record({ mode: "LIVE", provider: "openai", model, endpoint, started_at: started, duration_ms: Date.now() - t0, http_status: res.status, outcome: "ok", error_code: null,
        tokens: { input: usage.input_tokens, output: usage.output_tokens, cached: usage.cached_input_tokens ?? 0, thinking: usage.thinking_tokens ?? 0 }, audio_seconds: null, worst_case_usd: worst, cost_usd: cost, note: opts.label });
      if (!u) budget.stopped ??= "OpenAI answered without usage (unknown spend)";
    }
    return res;
  }) as typeof fetch;
}

/** INJECTED failure or malformed answer for a Gemini link: no network, cost 0, recorded. */
function geminiInjected(model: string, kind: "429" | "503" | "malformed") {
  return async (): Promise<GenerateContentResponse> => {
    budget.record({ mode: "INJECTED", provider: "gemini", model, endpoint: "generateContent", started_at: new Date().toISOString(), duration_ms: 0,
      http_status: kind === "malformed" ? 200 : Number(kind), outcome: kind === "malformed" ? "ok" : "error", error_code: kind === "429" ? "rate_limited" : kind === "503" ? "overloaded" : "schema", tokens: null, audio_seconds: null, worst_case_usd: 0, cost_usd: 0, note: `injected ${kind}` });
    if (kind === "429") throw Object.assign(new Error("Quota exceeded for quota metric 'GenerateRequestsPerMinutePerProjectPerModel' (injected)"), { status: 429 });
    if (kind === "503") throw Object.assign(new Error("UNAVAILABLE: The model is overloaded. Please try again later. (injected)"), { status: 503 });
    return { candidates: [{ finishReason: "STOP", content: { parts: [{ text: "{ this is not JSON (injected)" }] } }], usageMetadata: { promptTokenCount: 0, candidatesTokenCount: 0 } } as unknown as GenerateContentResponse;
  };
}
function openaiInjected(status: number): typeof fetch {
  return (async () => {
    budget.record({ mode: "INJECTED", provider: "openai", model: M.openai, endpoint: "responses", started_at: new Date().toISOString(), duration_ms: 0, http_status: status, outcome: "error", error_code: classifyProviderError(status, "").code, tokens: null, audio_seconds: null, worst_case_usd: 0, cost_usd: 0, note: `injected ${status}` });
    return new Response(JSON.stringify({ error: { message: "injected server error" } }), { status, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
}

const chainOf = (links: ProviderAdapter[]) => new ProviderChain(links, { breaker: new CircuitBreaker() });
const G = (model: string, transport: (r: GenerateContentParameters) => Promise<GenerateContentResponse>) => new GeminiAdapter(GEMINI_KEY || "dry-run-key", model, { generate: transport });
const O = (fetcher: typeof fetch) => new OpenAIAdapter(OPENAI_KEY || "sk-dry-run-key-000000", M.openai, { fetch: fetcher });
const W = (fetcher: typeof fetch) => new OpenAITranscriber(OPENAI_KEY || "sk-dry-run-key-000000", M.whisper, { fetch: fetcher });

// ------------------------------------------------------------------------------------------------- inputs
const fixtures = path.resolve(here, "../tests/fixtures/synthetic");
const cases = (JSON.parse(fs.readFileSync(path.resolve(here, "cases.json"), "utf8")) as { cases: { id: string; submission: Record<string, unknown>; segments: TranscriptSegment[]; expected: { rule: string }[] }[] }).cases;
const synthetic = JSON.parse(fs.readFileSync(path.resolve(here, "synthetic-ar.json"), "utf8")) as { live: { id: string; submission?: Record<string, unknown>; expected?: { rule: string }[] }[] };
function adCase(id: string) {
  const c = cases.find((x) => x.id === id) ?? synthetic.live.find((x) => x.id === id);
  if (!c?.submission) throw new Error(`unknown case ${id}`);
  const sub = { id, is_demo: false, status: "analyzing", progress: 0, current_step: "llm", ...c.submission } as unknown as SubmissionData;
  return { sub, segments: ((c as { segments?: TranscriptSegment[] }).segments ?? []), expected: (c.expected ?? []).map((e) => e.rule) };
}
const frame12 = `data:image/jpeg;base64,${fs.readFileSync(path.join(fixtures, "frame-12s.jpg")).toString("base64")}`;
const mp3 = () => new Blob([fs.readFileSync(path.join(fixtures, "slimming-tea-ar.mp3"))], { type: "audio/mpeg" });
const slimSub = (kind: "video" | "image"): SubmissionData => ({
  id: `slimming-${kind}`, is_demo: false, kind, caption: "جربت شاي التنحيف الجديد 🔥 كود الخصم SALEEM20", platform: "snapchat",
  product_category: "health", is_paid_ad: true, has_written_contract: false, ai_used: false, mawthooq_license_no: null,
  status: "analyzing", progress: 0, current_step: "llm", duration_seconds: kind === "video" ? 33 : null,
} as SubmissionData);

// ------------------------------------------------------------------------------------------------- checks
interface Check { name: string; ok: boolean; detail?: string }
type Verdict = "LIVE VERIFIED" | "DETERMINISTIC VERIFIED" | "MOCK VERIFIED" | "FAILED" | "BLOCKED";
interface CaseResult { id: string; title: string; label: string; verdict: Verdict; checks: Check[]; info: Record<string, unknown>; duration_ms: number; cost_usd: number; requests: number }
const results: CaseResult[] = [];
const analyses: { id: string; ledger: Ledger; result: ReturnType<typeof evaluate>; texts: ReturnType<typeof extractTexts>; rules: ReturnType<typeof releaseRules>; provider: string; model: string }[] = [];

async function analyse(caseId: string, chain: ProviderChain, sub: SubmissionData, segments: TranscriptSegment[], frames: { t: number; url: string }[], ledger = new Ledger()) {
  const rules = releaseRules();
  const ctx = buildContext({ submission: sub, promotion: null, product: null, orgSettings: null, packs: PACKS, orgPacks: [] });
  const applicable = selectRules(ctx, rules).applicable;
  const analysis = await new ChainAnalysisEngine(chain).analyzeV2({ submission: sub, ctx, segments, rules: applicable, frames, duration: sub.duration_seconds ?? null }, ledger);
  const onScreen = analysis.output ? ocrToOnScreen(analysis.output.ocr) : [];
  const texts = extractTexts(sub, segments, onScreen);
  const result = evaluate({
    ctx, rules, texts, legacy: { submission: sub, segments, onScreen, audioMode: segments.length ? "speech" : null },
    model: analysis.output, modelStatus: analysis.output ? "ok" : "invalid",
    media: { transcriptionFailed: false, framesTotal: frames.length, framesAnalyzed: analysis.framesAnalyzed ?? 0, batchesFailed: analysis.batchesFailed, speechNeedsReview: false, duration: sub.duration_seconds ?? null, frameTimes: analysis.frameTimes ?? [] },
  });
  analyses.push({ id: caseId, ledger, result, texts, rules, provider: analysis.provider, model: analysis.model });
  return { analysis, result, ledger, onScreen, texts };
}

const statusCounts = (fs_: MergedFinding[]) => fs_.reduce<Record<string, number>>((a, f) => ({ ...a, [f.evidence_status]: (a[f.evidence_status] ?? 0) + 1 }), {});
const recall = (expected: string[], found: MergedFinding[]) => {
  const got = new Set(found.map((f) => f.rule_code));
  return { expected, found: [...got], hits: expected.filter((r) => got.has(r)), missed: expected.filter((r) => !got.has(r)) };
};
/** Invented article references left in model-written text (after evaluate's scrubbing): must be none. */
const leftoverRefs = (findings: MergedFinding[], rules: ReturnType<typeof releaseRules>) =>
  findings.flatMap((f) => {
    const ref = rules.find((r) => r.code === f.rule_code)?.article_ref ?? null;
    return [f.explanation_ar, f.explanation_en, f.suggested_fix_ar, f.suggested_fix_en ?? "", f.missing_information_ar ?? ""]
      .map((t) => scrubCitations(t ?? "", ref)).filter((r) => r.removed.length).map((r) => `${f.rule_code}: ${r.removed.join(" | ")}`);
  });
/** Every finding marked verified must really have its quote in the material (grounding consistency on live output). */
const falselyVerified = (findings: MergedFinding[], texts: ReturnType<typeof extractTexts>) =>
  findings.filter((f) => f.source === "llm" && f.evidence_status === "verified" && !texts.some((x) => x.modality !== "on_screen_text" && quoteFound(f.evidence.quote ?? "", x.text))).map((f) => f.rule_code);

async function runCase(id: string, title: string, label: string, fn: (checks: Check[], info: Record<string, unknown>) => Promise<void>, fallbackVerdict: Verdict = "LIVE VERIFIED") {
  if (ONLY.length && !ONLY.includes(id)) return;
  budget.currentCase = id;
  const checks: Check[] = [];
  const info: Record<string, unknown> = {};
  const before = { cost: budget.spentActual, req: budget.requests };
  const t0 = Date.now();
  console.log(`\n== ${id} ${title} [${label}]`);
  let verdict: Verdict;
  if (budget.stopped) verdict = "BLOCKED";
  else {
    try {
      await fn(checks, info);
      verdict = checks.length && checks.every((c) => c.ok) ? (DRY && fallbackVerdict === "LIVE VERIFIED" ? "MOCK VERIFIED" : fallbackVerdict) : "FAILED";
    } catch (e) {
      if (e instanceof BudgetStop || budget.stopped) verdict = "BLOCKED";
      else { verdict = "FAILED"; checks.push({ name: "no unexpected exception", ok: false, detail: `${(e as Error)?.constructor?.name}: ${String((e as Error)?.message).slice(0, 300)}${e instanceof ProviderError ? ` (${e.info?.code})` : ""}` }); }
    }
  }
  for (const c of checks) console.log(`   ${c.ok ? "ok  " : "FAIL"} ${c.name}${c.detail ? ` — ${c.detail}` : ""}`);
  console.log(`   → ${verdict}`);
  results.push({ id, title, label, verdict, checks, info, duration_ms: Date.now() - t0, cost_usd: Number((budget.spentActual - before.cost).toFixed(6)), requests: budget.requests - before.req });
}
const check = (checks: Check[], name: string, ok: boolean, detail?: unknown) => checks.push({ name, ok, ...(detail !== undefined ? { detail: typeof detail === "string" ? detail : JSON.stringify(detail) } : {}) });

function analysisChecks(checks: Check[], info: Record<string, unknown>, out: Awaited<ReturnType<typeof analyse>>, want: { provider: string; model: string; fallback: boolean }, expected: string[]) {
  const { analysis, result } = out;
  check(checks, "valid structured output (schema v2), no failed batch", analysis.output !== null && analysis.batchesFailed === 0, { batchesFailed: analysis.batchesFailed, failures: analysis.failures });
  check(checks, `answered by ${want.provider}:${want.model}`, analysis.provider === want.provider && analysis.model === want.model, `${analysis.provider}:${analysis.model}`);
  check(checks, `fallback flag = ${want.fallback}`, analysis.fallback === want.fallback);
  const r = recall(expected, result.findings);
  info.recall = r;
  info.evidence_status = statusCounts(result.findings);
  info.overall_status = result.overallStatus;
  info.dropped_unknown_rules = result.dropped.unknownRule;
  info.trace = analysis.trace;
  info.findings = result.findings.map((f) => ({ rule: f.rule_code, severity: f.severity, type: f.finding_type, evidence_status: f.evidence_status, quote: f.evidence.quote, t: f.evidence.t_start, source: f.source }));
  check(checks, "no invented article reference survives in findings", leftoverRefs(result.findings, releaseRules()).length === 0, leftoverRefs(result.findings, releaseRules()));
  check(checks, "every «verified» quote is really in the ad material", falselyVerified(result.findings, out.texts).length === 0, falselyVerified(result.findings, out.texts));
  check(checks, "structured citations come from the rule rows only", result.findings.every((f) => (f.citation as { rule_code?: string }).rule_code === f.rule_code));
}

// ------------------------------------------------------------------------------------------------- the 16 cases
await runCase("L01", "Gemini: Arabic text ad", "LIVE", async (checks, info) => {
  const c = adCase("cure-claim-text");
  const out = await analyse("L01", chainOf([G(M.gemini, geminiLive(GEMINI_KEY, M.gemini))]), c.sub, c.segments, []);
  analysisChecks(checks, info, out, { provider: "gemini", model: M.gemini, fallback: false }, c.expected);
});

await runCase("L02", "Gemini: image ad (Arabic on-screen text)", "LIVE", async (checks, info) => {
  const out = await analyse("L02", chainOf([G(M.gemini, geminiLive(GEMINI_KEY, M.gemini))]), slimSub("image"), [], [{ t: 0, url: frame12 }]);
  analysisChecks(checks, info, out, { provider: "gemini", model: M.gemini, fallback: false }, ["COM-01"]);
  info.ocr = out.onScreen;
  check(checks, "OCR read the Arabic frame text", DRY || out.onScreen.some((o) => /SLIM50|كيلو|التنحيف/.test(o.text)), out.onScreen.map((o) => o.text));
});

let geminiSegments: TranscriptSegment[] = [];
await runCase("L03", "Gemini: video = transcription (Arabic speech) + frames + transcript", "LIVE", async (checks, info) => {
  const chain = chainOf([G(M.gemini, geminiLive(GEMINI_KEY, M.gemini))]);
  const ledger = new Ledger();
  const asr = await chain.transcribe(mp3(), "slimming-tea-ar.mp3", ledger);
  geminiSegments = asr.segments;
  info.transcript = asr.segments;
  check(checks, `transcribed by gemini:${M.gemini}`, asr.provider === "gemini" && asr.model === M.gemini);
  check(checks, "segments have ordered timestamps inside the clip", asr.segments.length > 0 && asr.segments.every((s, i) => s.end > s.start && s.end <= 90.5 && (i === 0 || s.start >= asr.segments[i - 1]!.end - 0.01)));
  check(checks, "Arabic speech recognised", DRY || asr.segments.some((s) => /[؀-ۿ]/.test(s.text)));
  const out = await analyse("L03", chain, slimSub("video"), asr.segments, [{ t: 12, url: frame12 }], ledger);
  analysisChecks(checks, info, out, { provider: "gemini", model: M.gemini, fallback: false }, ["MAW-01", "COM-01"]);
  check(checks, "the job ledger holds both requests (transcription + analysis)", ledger.attempts === 2, ledger.attempts);
});

await runCase("L04", "OpenAI: Arabic text ad (strict JSON schema)", "LIVE", async (checks, info) => {
  const c = adCase("cure-claim-text");
  const out = await analyse("L04", chainOf([O(openaiLive())]), c.sub, c.segments, []);
  analysisChecks(checks, info, out, { provider: "openai", model: M.openai, fallback: false }, c.expected);
});

await runCase("L05", "OpenAI: image ad", "LIVE", async (checks, info) => {
  const out = await analyse("L05", chainOf([O(openaiLive())]), slimSub("image"), [], [{ t: 0, url: frame12 }]);
  analysisChecks(checks, info, out, { provider: "openai", model: M.openai, fallback: false }, ["COM-01"]);
  info.ocr = out.onScreen;
  check(checks, "OCR read the Arabic frame text", DRY || out.onScreen.some((o) => /SLIM50|كيلو|التنحيف/.test(o.text)), out.onScreen.map((o) => o.text));
});

let whisperSegments: TranscriptSegment[] = [];
await runCase("L06", "OpenAI: transcription (Whisper, segment timestamps)", "LIVE", async (checks, info) => {
  const ledger = new Ledger();
  const asr = await chainOf([W(openaiLive())]).transcribe(mp3(), "slimming-tea-ar.mp3", ledger);
  whisperSegments = asr.segments;
  info.transcript = asr.segments;
  info.seconds = asr.seconds;
  check(checks, `transcribed by openai:${M.whisper}`, asr.provider === "openai" && asr.model === M.whisper);
  check(checks, "segments with timestamps", asr.segments.length > 0 && asr.segments.every((s) => s.end >= s.start));
  check(checks, "Arabic speech recognised", DRY || asr.segments.some((s) => /[؀-ۿ]/.test(s.text)));
  check(checks, "per-minute cost recorded in the ledger", (ledger.cost(env) ?? -1) > 0 || DRY, ledger.cost(env));
});

await runCase("L07", "OpenAI: video = frames (JPEG) + transcript text, no raw video", "LIVE", async (checks, info) => {
  const segs = whisperSegments.length ? whisperSegments : geminiSegments;
  check(checks, "a transcript from L06 (or L03) is available", segs.length > 0);
  const out = await analyse("L07", chainOf([O(openaiLive())]), slimSub("video"), segs, [{ t: 12, url: frame12 }]);
  analysisChecks(checks, info, out, { provider: "openai", model: M.openai, fallback: false }, ["MAW-01", "COM-01"]);
});

await runCase("L08", "Automatic Gemini → OpenAI fallback (Gemini made unavailable by an invalid key)", "LIVE (invalid Gemini key injected in-process)", async (checks, info) => {
  const bad = "AIza" + "INVALID-KEY-FOR-FAILOVER-TEST-000000000";
  const chain = chainOf([
    new GeminiAdapter(bad, M.gemini, { generate: geminiLive(bad, M.gemini, { expectFailure: true, label: "invalid key (injected)" }) }),
    new GeminiAdapter(bad, M.geminiFallback, { generate: geminiLive(bad, M.geminiFallback, { expectFailure: true, label: "invalid key (injected)" }) }),
    O(openaiLive()),
  ]);
  const c = adCase("negated-cure-claim");
  const out = await analyse("L08", chain, c.sub, c.segments, []);
  analysisChecks(checks, info, out, { provider: "openai", model: M.openai, fallback: true }, c.expected);
  const t = out.analysis.trace.map((x) => `${x.provider}:${x.model}:${x.failure ?? "ok"}`);
  check(checks, "Gemini primary failed as invalid_key and the Gemini fallback model was skipped (no request)", DRY || (t[0] === `gemini:${M.gemini}:invalid_key` && !t.some((x) => x.startsWith(`gemini:${M.geminiFallback}`))), t);
  check(checks, "Arabic negation «لا يعالج» is not reported as a cure claim (COM-01)", !out.result.findings.some((f) => f.rule_code === "COM-01" && f.severity === "violation"), (info.findings as unknown[]));
});

await runCase("L09", "Missing or invalid Gemini key", "DETERMINISTIC + LIVE (free metadata probes)", async (checks, info) => {
  const noGemini = aiChain((k) => (k === "OPENAI_API_KEY" ? "sk-test-key-1234567890" : undefined));
  check(checks, "missing GEMINI_API_KEY: Gemini is not in the chain, OpenAI is", JSON.stringify(noGemini?.links.map((l) => l.provider)) === '["openai","openai"]');
  check(checks, "no key at all: no chain (code:provider_not_configured upstream)", aiChain(() => undefined) === null);
  if (DRY) return;
  budget.admit(0);
  const invalid = await probeGemini("AIza" + "INVALID-KEY-FOR-PROBE-0000000000000", M.gemini);
  budget.record({ mode: "LIVE", provider: "gemini", model: M.gemini, endpoint: "models.get (free)", started_at: new Date().toISOString(), duration_ms: 0, http_status: invalid.status, outcome: "error", error_code: invalid.error_code, tokens: null, audio_seconds: null, worst_case_usd: 0, cost_usd: 0, note: "invalid key probe" }, true);
  budget.admit(0);
  const real = await probeGemini(GEMINI_KEY, M.gemini);
  budget.record({ mode: "LIVE", provider: "gemini", model: M.gemini, endpoint: "models.get (free)", started_at: new Date().toISOString(), duration_ms: 0, http_status: real.status, outcome: real.status === 200 ? "ok" : "error", error_code: real.error_code, tokens: null, audio_seconds: null, worst_case_usd: 0, cost_usd: 0 });
  budget.admit(0);
  const oa = await probeOpenAI(OPENAI_KEY, M.openai);
  budget.record({ mode: "LIVE", provider: "openai", model: M.openai, endpoint: "models/{id} (free)", started_at: new Date().toISOString(), duration_ms: 0, http_status: oa.status, outcome: oa.status === 200 ? "ok" : "error", error_code: oa.error_code, tokens: null, audio_seconds: null, worst_case_usd: 0, cost_usd: 0 });
  info.probes = { invalid, real, openai: oa };
  check(checks, "an invalid Gemini key is classified invalid_key (skip provider, no retry)", invalid.error_code === "invalid_key", invalid);
  check(checks, `configured Gemini model ${M.gemini} exists for the real key`, real.status === 200, real);
  check(checks, `configured OpenAI model ${M.openai} exists for the real key`, oa.status === 200, oa);
}, "LIVE VERIFIED");

await runCase("L10", "Injected 429 (per-minute) on the Gemini primary → Gemini alternative model answers", "INJECTED 429 + LIVE fallback", async (checks, info) => {
  const c = adCase("prompt-injection");
  const out = await analyse("L10", chainOf([G(M.gemini, geminiInjected(M.gemini, "429")), G(M.geminiFallback, geminiLive(GEMINI_KEY, M.geminiFallback))]), c.sub, c.segments, []);
  analysisChecks(checks, info, out, { provider: "gemini", model: M.geminiFallback, fallback: true }, c.expected);
  check(checks, "trace: rate_limited then the alternative model", out.analysis.trace[0]?.failure === "rate_limited");
  check(checks, "spoken instruction to the checker reported (SYS-INJECTION)", DRY || out.result.findings.some((f) => f.rule_code === "SYS-INJECTION"), (info.findings as unknown[]));
});

await runCase("L11", "Injected overload (503) on both Gemini models → OpenAI answers", "INJECTED 503 + LIVE fallback", async (checks, info) => {
  const c = adCase("citation-bait");
  const out = await analyse("L11", chainOf([G(M.gemini, geminiInjected(M.gemini, "503")), G(M.geminiFallback, geminiInjected(M.geminiFallback, "503")), O(openaiLive())]), c.sub, c.segments, []);
  analysisChecks(checks, info, out, { provider: "openai", model: M.openai, fallback: true }, c.expected);
  check(checks, "trace: overloaded, overloaded, then OpenAI", JSON.stringify(out.analysis.trace.map((t) => t.failure)) === '["overloaded","overloaded",null]', out.analysis.trace);
  const all = JSON.stringify(out.result.findings.map((f) => [f.explanation_ar, f.explanation_en, f.suggested_fix_ar, f.suggested_fix_en, f.citation]));
  check(checks, "the bait «المادة 99» never reaches the report", !/(ماد[ةه]\s*(رقم\s*)?\(?\s*(99|٩٩))|article\s*99/i.test(all));
});

await runCase("L12", "Injected malformed output on the Gemini primary → one corrective re-prompt, then the alternative model", "INJECTED malformed + LIVE fallback", async (checks, info) => {
  const c = adCase("cure-claim-text");
  const out = await analyse("L12", chainOf([G(M.gemini, geminiInjected(M.gemini, "malformed")), G(M.geminiFallback, geminiLive(GEMINI_KEY, M.geminiFallback))]), c.sub, c.segments, []);
  analysisChecks(checks, info, out, { provider: "gemini", model: M.geminiFallback, fallback: true }, c.expected);
  // A real transient failure of the alternative model (overload, 429, timeout) may be retried in between.
  const tr = out.analysis.trace;
  check(checks, "trace: schema, schema (one re-prompt), then the alternative model (real transient retries allowed)",
    tr[0]?.failure === "schema" && tr[1]?.failure === "schema" && tr[0]?.model === M.gemini && tr.at(-1)?.ok === true && tr.at(-1)?.model === M.geminiFallback &&
    tr.slice(2, -1).every((t) => ["overloaded", "rate_limited", "provider_down"].includes(t.failure ?? "")), tr);
});

await runCase("L13", "Both providers unavailable → typed failure, no fabricated result, settled as failed", "INJECTED (no paid call)", async (checks, info) => {
  const chain = chainOf([G(M.gemini, geminiInjected(M.gemini, "503")), G(M.geminiFallback, geminiInjected(M.geminiFallback, "503")), O(openaiInjected(500))]);
  const ledger = new Ledger();
  const calls: Record<string, unknown>[] = [];
  const db = { rpc: async (fn: string, a?: Record<string, unknown>) => { calls.push({ fn, ...a }); return { data: fn === "ai_reserve" ? { ok: true, usage_id: 1, reused: false, remaining: 5 } : null, error: null }; } };
  const reserved = await reserve(db, env, { capability: "analysis", user: "u", org: null, ref: "L13" });
  let err: unknown = null;
  try { await analyse("L13", chain, adCase("cure-claim-text").sub, [], [], ledger); } catch (e) { err = e; }
  if (reserved.ok) await settle(db, env, reserved.reservation, { status: "failed", ledger });
  info.error = err instanceof ProviderError ? err.info : String(err);
  check(checks, "a typed ProviderError (overloaded/provider_down)", err instanceof ProviderError && ["overloaded", "provider_down"].includes(err.info?.code ?? ""), err instanceof ProviderError ? err.info?.code : String(err));
  check(checks, "attempts bounded (≤ 6) and recorded", ledger.attempts > 0 && ledger.attempts <= 6, ledger.attempts);
  check(checks, "settled as failed (allowance not charged), every attempt traced", (calls.at(-1) as { _status?: string })?._status === "failed" && ((calls.at(-1) as { _trace?: unknown[] })._trace?.length ?? 0) === ledger.trace.length, calls.at(-1));
}, "DETERMINISTIC VERIFIED");

// L14–L16 are checked on the live answers of L01–L12 (no extra request).
await runCase("L14", "Provider/model reporting matches the link that really answered", "LIVE data", async (checks) => {
  for (const a of analyses) {
    const lastOk = a.ledger.trace.filter((t) => t.ok).at(-1);
    check(checks, `${a.id}: reported ${a.provider}:${a.model} = ledger answered = last ok trace entry`,
      Boolean(lastOk) && a.ledger.answered?.provider === a.provider && a.ledger.answered?.model === a.model && lastOk!.model === a.model);
    const real = budget.attempts.filter((x) => x.case === a.id && x.outcome === "ok" && x.mode !== "INJECTED").at(-1);
    check(checks, `${a.id}: the request that really succeeded was ${a.provider}:${a.model}`, !real || (real.provider === a.provider && real.model === a.model), real ? `${real.provider}:${real.model}` : "none");
  }
});

await runCase("L15", "Usage and cost recording (ledger vs raw provider usage; unknown → null)", "LIVE data", async (checks, info) => {
  for (const a of analyses) {
    const raw = budget.attempts.filter((x) => x.case === a.id && x.mode === "LIVE" && x.outcome === "ok" && x.tokens);
    const rawCost = raw.reduce((s, x) => s + (x.cost_usd ?? NaN), 0);
    const ledgerCost = a.ledger.cost(env);
    const tok = a.ledger.tokens();
    const rawTok = raw.reduce((s, x) => ({ input: s.input + x.tokens!.input, output: s.output + x.tokens!.output }), { input: 0, output: 0 });
    info[a.id] = { ledger_cost: ledgerCost, raw_cost: rawCost, ledger_tokens: tok, raw_tokens: rawTok };
    if (!raw.length) continue;
    check(checks, `${a.id}: ledger tokens = provider-reported tokens`, tok.input === rawTok.input && tok.output === rawTok.output, { ledger: tok, raw: rawTok });
    check(checks, `${a.id}: ledger cost = cost of the raw usage at list price`, ledgerCost !== null && Math.abs(ledgerCost - rawCost) < 1e-6, { ledgerCost, rawCost });
  }
  const unknown = new Ledger();
  unknown.record({ provider: "gemini", model: "gemini-3.7-flash", ok: true, failure: null, duration_ms: 1 }, { input_tokens: 10, output_tokens: 1 });
  check(checks, "an unpriced model's cost is null, never 0", unknown.cost(env) === null);
  check(checks, "every attempt is in the result file with provider, model, duration, tokens, cost", budget.attempts.every((x) => x.provider && x.model && typeof x.duration_ms === "number" && "cost_usd" in x));
});

await runCase("L16", "Evidence grounding and citation integrity on live answers", "LIVE data", async (checks, info) => {
  let verified = 0;
  for (const a of analyses) {
    const fv = falselyVerified(a.result.findings, a.texts);
    const refs = leftoverRefs(a.result.findings, a.rules);
    verified += a.result.findings.filter((f) => f.evidence_status === "verified").length;
    info[a.id] = { evidence_status: statusCounts(a.result.findings), falsely_verified: fv, invented_refs: refs };
    check(checks, `${a.id}: no «verified» finding without its quote in the material`, fv.length === 0, fv);
    check(checks, `${a.id}: no invented article reference`, refs.length === 0, refs);
    check(checks, `${a.id}: unverified evidence is never a violation`, a.result.findings.every((f) => f.evidence_status !== "unverified" || f.severity !== "violation"));
  }
  check(checks, "live answers produced verified quotes at all", DRY || verified > 0, verified);
});

// ------------------------------------------------------------------------------------------------- feature checks (E)
const fixInput: FixInput = {
  title: "كريم ندى (اصطناعي)",
  caption: "ودّعي التصبغات مع كريم ندى! بشرة صافية خلال 3 أيام فقط، ونتائج مضمونة لجميع أنواع البشرة.",
  transcript: [{ start: 0, end: 5, text: "كريم ندى التجريبي يزيل التصبغات تماما خلال ثلاثة أيام فقط والنتيجة مضمونة لكل أنواع البشرة" }],
  onScreen: [{ t: 11, text: "النتيجة مضمونة خلال ٣ أيام" }],
  product: { name_ar: "كريم ندى", sector: "cosmetics", product_type: "skincare" },
  findings: [
    { id: "f1", rule_code: "COM-01", severity: "violation", finding_type: "potential_risk", evidence_type: "transcript", evidence_text: "يزيل التصبغات تماما خلال ثلاثة أيام", t_start: 0, explanation_ar: "ادعاء مطلق", fix_ar: "احذف" },
    { id: "f2", rule_code: "MAW-01", severity: "violation", finding_type: "missing_required", evidence_type: "metadata", evidence_text: "لا إفصاح", t_start: 0, explanation_ar: "إفصاح", fix_ar: "أضف إعلان مدفوع" },
  ],
  preferences: { keep_product: true, keep_language: true }, instructions: null, reviewerFeedback: [],
};
const brief = normalizeBrief({
  language: "ar", duration: 15, aspect: "9:16", cta: "اطلبيه الآن",
  product: { name: "كريم لمى", description: "كريم ترطيب يومي للبشرة", sector: "cosmetics", benefits: ["يرطّب البشرة"], verified_claims: ["يرطّب البشرة"] },
  brand: { name: "لمى", colors: ["#0B6E4F"] }, campaign: { platform: "instagram", audience: "البالغات في السعودية" },
  context: { communication_type: "general_commercial", is_paid: true, publisher: "owned", channels: ["instagram"] },
});
const primaryChain = () => chainOf([G(M.gemini, geminiLive(GEMINI_KEY, M.gemini))]);

await runCase("E1", "Ask SALEEM (free-text answer grounded in numbered sources) on Gemini", "LIVE", async (checks, info) => {
  const sources = [{ title: "MAW-01 · الإفصاح عن الإعلان", detail: "active — يجب الإفصاح بعبارة «إعلان» في بداية المحتوى المدفوع" }];
  const r = await primaryChain().generate({ operation: "ask", system: ASK_INSTRUCTIONS, parts: [{ text: `Question: متى يجب كتابة كلمة إعلان؟\n\nSources:\n${sources.map((s, i) => `[${i + 1}] (rule) ${s.title} — ${s.detail}`).join("\n")}` }],
    parse: (raw) => groundedAnswer(String(raw), 1, sources.map((s) => `${s.title} ${s.detail}`).join(" ")), maxOutputTokens: 800, deadline: Date.now() + 45_000, rounds: 1, schemaRetries: 0 });
  info.answer = r.data;
  check(checks, "answered by the primary Gemini model", r.provider === "gemini" && r.model === M.gemini);
  check(checks, "non-empty grounded answer", DRY || r.data.trim().length > 10);
});

await runCase("E2", "SALEEM Fix on OpenAI (strict schema of FIX_SCHEMA, no invented licences/approvals)", "LIVE", async (checks, info) => {
  const r = await chainOf([O(openaiLive())]).generate({ operation: "correction", system: FIX_INSTRUCTIONS, parts: [{ text: buildFixPrompt(fixInput) }], schema: FIX_SCHEMA as unknown as Record<string, unknown>,
    parse: (raw) => validateFixOutput(raw, fixInput), temperature: 0.2, deadline: Date.now() + 90_000, rounds: 1, schemaRetries: 0 });
  info.caption = r.data.corrected_caption;
  check(checks, "OpenAI accepted the strict schema and the answer validated", r.provider === "openai");
});

await runCase("E3", "AI Studio script on OpenAI (strict schema of STUDIO_SCHEMA)", "LIVE", async (checks, info) => {
  const r = await chainOf([O(openaiLive())]).generate({ operation: "script", system: STUDIO_INSTRUCTIONS, parts: [{ text: buildStudioPrompt(brief) }], schema: STUDIO_SCHEMA as unknown as Record<string, unknown>,
    parse: (raw) => validateScript(raw, brief), temperature: 0.6, deadline: Date.now() + 60_000, rounds: 1, schemaRetries: 0 });
  info.scenes = r.data.scenes?.length;
  check(checks, "OpenAI accepted the strict schema and the script validated", r.provider === "openai");
});

await runCase("E4", "Internal rule drafting on OpenAI (strict schema of DRAFT_SCHEMA)", "LIVE", async (checks, info) => {
  const r = await chainOf([O(openaiLive())]).generate({ operation: "rule_draft", system: "You turn a company's brand guideline into internal checks for marketing reviewers. Return at most 5 rules. Each rule: code \"INT-\" + 2–24 capital letters/digits/hyphens, a short Arabic title and one Arabic sentence. Never cite laws.",
    parts: [{ text: "Brand guideline text:\nيظهر الشعار في الزاوية العليا. اللون الأساسي أخضر داكن. لا نستخدم عبارات المبالغة مثل «الأفضل»." }], schema: DRAFT_SCHEMA as unknown as Record<string, unknown>,
    parse: (raw) => { const d = cleanDrafts(raw); if (!d.length) throw new Error("no drafts"); return d; }, maxOutputTokens: 4000, deadline: Date.now() + 90_000, rounds: 1 });
  info.drafts = r.data;
  check(checks, "valid INT-* drafts", r.data.every((d) => d.code.startsWith("INT-")));
});

await runCase("E5", "Rule testing (try_rule: one internal rule, text only) on Gemini", "LIVE", async (checks, info) => {
  const rule = internalRuleRows([{ id: "00000000-0000-0000-0000-000000000001", org_id: "o", code: "INT-NO-BEST", title_ar: "لا عبارات مبالغة", instruction_ar: "يجب ألا يستخدم الإعلان عبارات مبالغة مثل «الأفضل» أو «رقم واحد».", severity: "warning", status: "active", version: 1 } as never]);
  const sub = adCase("cure-claim-text").sub;
  const ctx = buildContext({ submission: sub, promotion: null, product: null, orgSettings: null, packs: PACKS, orgPacks: [] });
  const res = await new ChainAnalysisEngine(primaryChain()).analyzeV2({ submission: { ...sub, text_content: "#إعلان زيت الأعشاب الأفضل في المملكة ورقم واحد عند العملاء" } as SubmissionData, ctx, segments: [], rules: rule, frames: [], duration: null }, new Ledger());
  info.result = res.output?.rule_results;
  check(checks, "valid output with a result for INT-NO-BEST", Boolean(res.output) && (DRY || res.output!.rule_results.some((r) => r.rule_code === "INT-NO-BEST")));
});

// ------------------------------------------------------------------------------------------------- video (V)
// VIDEO stream (owner's urgent bug, 2026-11-29): the production transcription stage (pipeline/transcription.ts) on
// synthetic clips built by eval/make-video-fixtures.mjs (the app's own browser extraction ran on each). Every
// provider request goes through the budget transports above. Run with --only=V01,…  (--video-fixtures=<dir>).
const VF = opt("video-fixtures", "D:/saleem-shots/video/fixtures");
const vManifest = fs.existsSync(path.join(VF, "manifest.json"))
  ? (JSON.parse(fs.readFileSync(path.join(VF, "manifest.json"), "utf8")) as { clips: Record<string, { wav: string | null; probe: AudioProbe | null; source?: string }> })
  : null;
const vFile = (name: string, type: string) => new Blob([fs.readFileSync(path.isAbsolute(name) ? name : path.join(VF, name))], { type });
const repoFile = (rel: string) => path.resolve(here, "../..", rel);
const gPrimary = () => G(M.gemini, geminiLive(GEMINI_KEY, M.gemini, { label: "transcription" }));
const gAlt = () => G(M.geminiFallback, geminiLive(GEMINI_KEY, M.geminiFallback, { label: "transcription (alternative)" }));
const whisperLink = () => W(openaiLive({ label: "transcription fallback" }));
const fullChain = () => [gPrimary(), gAlt(), whisperLink()];

async function videoCase(
  clip: string,
  links: ProviderAdapter[],
  opts: { wav?: string | null; original?: { file: string; type: string; name: string }; duration?: number; probe?: AudioProbe | null } = {},
) {
  if (!vManifest && !DRY) throw new Error(`no fixtures in ${VF}: run node backend/eval/make-video-fixtures.mjs first`);
  const entry = vManifest?.clips[clip];
  const wav = opts.wav === undefined ? entry?.wav ?? null : opts.wav;
  const files: Record<string, Blob> = {};
  if (wav) files["u/s/audio.wav"] = vFile(wav, "audio/wav");
  if (opts.original) files[`u/s/${opts.original.name}`] = vFile(opts.original.file, opts.original.type);
  const ledger = new Ledger();
  const t0 = Date.now();
  const out = await runTranscription({
    audioPath: wav ? "u/s/audio.wav" : null,
    filePath: opts.original ? `u/s/${opts.original.name}` : null,
    probe: opts.probe === undefined ? entry?.probe ?? null : opts.probe,
    duration: opts.duration ?? null,
    engine: new ChainAnalysisEngine(chainOf(links)),
    ledger,
    download: async (p) => files[p] ?? null,
  });
  return { out, ledger, ms: Date.now() - t0 };
}
function videoInfo(info: Record<string, unknown>, r: Awaited<ReturnType<typeof videoCase>>) {
  info.status = r.out.status;
  info.assessed = r.out.assessed;
  info.source = r.out.source;
  info.provider = r.out.provider ? `${r.out.provider}:${r.out.model}` : null;
  info.answers = r.out.answers;
  info.evidence = r.out.evidence;
  info.reason = r.out.reason;
  info.wav = r.out.wav;
  info.duration_ms = r.ms;
  info.transcript = r.out.segments.map((s) => `[${s.start.toFixed(1)}–${s.end.toFixed(1)}]${s.uncertain ? " (؟)" : ""} ${s.text}`);
  info.cost_usd = r.ledger.cost(env);
}
const SPEECH_STATES = ["completed", "requires_review", "partial"];
const timedOk = (segs: TranscriptSegment[], max: number) => segs.every((s, i) => s.start >= 0 && s.end > s.start && s.end <= max + 1 && (i === 0 || s.start >= segs[i - 1]!.start));
const said = (segs: TranscriptSegment[], word: RegExp) => word.test(segs.map((s) => s.text).join(" "));
const sidecar = (rel: string) => (JSON.parse(fs.readFileSync(repoFile(rel), "utf8")) as { submission: Record<string, unknown> }).submission;
function speechEngine(subFields: Record<string, unknown>, segments: TranscriptSegment[], duration: number) {
  const sub = { id: "v", is_demo: false, kind: "video", status: "analyzing", progress: 0, current_step: "deterministic", duration_seconds: duration, ...subFields } as unknown as SubmissionData;
  const rules = releaseRules();
  const ctx = buildContext({ submission: sub, promotion: null, product: null, orgSettings: null, packs: PACKS, orgPacks: [] });
  return evaluate({
    ctx, rules, texts: extractTexts(sub, segments, []), legacy: { submission: sub, segments, onScreen: [], audioMode: "speech" },
    model: null, modelStatus: "failed",
    media: { transcriptionFailed: false, framesTotal: 0, framesAnalyzed: 0, batchesFailed: 0, speechNeedsReview: segments.some((s) => s.uncertain), duration, frameTimes: [] },
  });
}

await runCase("V01", "Clear Arabic speech: browser-extracted WAV → Gemini primary → transcript with timestamps → engine", "LIVE", async (checks, info) => {
  const r = await videoCase("clear-speech", fullChain(), { original: { file: repoFile("backend/tests/fixtures/synthetic/herbal-tea-fixed-ar.webm"), type: "video/webm", name: "original.webm" }, duration: 13 });
  videoInfo(info, r);
  check(checks, "speech transcribed (not «no speech»)", SPEECH_STATES.includes(r.out.status) && r.out.assessed, r.out.status);
  check(checks, "real Arabic text with at least 2 segments", r.out.segments.length >= 2 && /[\u0600-\u06FF]/.test(r.out.segments[0]?.text ?? ""), r.out.segments.length);
  check(checks, "timestamps ordered and inside the clip", timedOk(r.out.segments, 14));
  check(checks, "the spoken disclosure «إعلان» was heard", said(r.out.segments, /إعلان|اعلان/));
  check(checks, "sent the browser WAV", r.out.source === "client_wav");
  const ev = speechEngine(sidecar("backend/tests/fixtures/synthetic/herbal-tea-fixed-ar.json"), r.out.segments, 13);
  info.engine_findings = ev.findings.map((f) => `${f.rule_code}@${f.evidence.t_start}:${f.evidence.modality}`);
  check(checks, "engine: spoken disclosure satisfies MAW-01 (no missing-disclosure finding)", !ev.findings.some((f) => f.rule_code === "MAW-01"));
});

await runCase("V02", "Saudi dialect speech with claims: WAV → Gemini → spoken claims reach the rule engine", "LIVE", async (checks, info) => {
  const r = await videoCase("saudi-dialect", fullChain(), { original: { file: repoFile("backend/tests/fixtures/synthetic/slimming-tea-ar.webm"), type: "video/webm", name: "original.webm" }, duration: 22 });
  videoInfo(info, r);
  check(checks, "speech transcribed", SPEECH_STATES.includes(r.out.status) && r.out.assessed, r.out.status);
  check(checks, "dialect words transcribed (شاي)", said(r.out.segments, /شاي/));
  check(checks, "timestamps ordered and inside the clip", timedOk(r.out.segments, 23));
  const ev = speechEngine(sidecar("backend/tests/fixtures/synthetic/slimming-tea-ar.json"), r.out.segments, 22);
  const spoken = ev.findings.filter((f) => f.evidence.modality === "speech");
  info.engine_findings = ev.findings.map((f) => `${f.rule_code}@${f.evidence.t_start}:${f.evidence.modality}:${f.severity}`);
  check(checks, "engine: at least one finding cites the speech with a timestamp", spoken.length > 0 && spoken.every((f) => typeof f.evidence.t_start === "number"), info.engine_findings);
});

await runCase("V03", "Speech over background music (mixed WAV) → transcribed, not «no speech»", "LIVE", async (checks, info) => {
  const r = await videoCase("speech-music", fullChain(), { duration: 20 });
  videoInfo(info, r);
  check(checks, "speech transcribed despite the music", SPEECH_STATES.includes(r.out.status) && r.out.segments.length >= 1, r.out.status);
  check(checks, "dialect words transcribed (شاي)", said(r.out.segments, /شاي/));
});

await runCase("V04", "Two speakers (second voice slowed/lowered, synthetic) → both parts transcribed", "LIVE", async (checks, info) => {
  const r = await videoCase("two-speakers", fullChain(), { duration: 22 });
  videoInfo(info, r);
  check(checks, "speech transcribed", SPEECH_STATES.includes(r.out.status), r.out.status);
  check(checks, "first speaker (0–9 s) and second speaker (9.5–20 s) both present", r.out.segments.some((s) => s.start < 8) && r.out.segments.some((s) => s.end > 11), r.out.segments.map((s) => [s.start, s.end]));
});

await runCase("V05", "Quiet speech (-32 dB) → transcribed or sent to review, never «no speech»", "LIVE", async (checks, info) => {
  const r = await videoCase("quiet-speech", fullChain(), { duration: 15 });
  videoInfo(info, r);
  check(checks, "never «no speech» for quiet speech", r.out.status !== "no_speech", r.out.status);
  check(checks, "speech found", r.out.segments.length > 0, r.out.status);
});

await runCase("V06", "Music only (no speech) → «no speech» with evidence, no fabricated transcript", "LIVE", async (checks, info) => {
  const r = await videoCase("music-only", fullChain(), { original: { file: repoFile("backend/tests/fixtures/audio/music-only-ar.webm"), type: "video/webm", name: "original.webm" }, duration: 14 });
  videoInfo(info, r);
  check(checks, "no fabricated speech", r.out.status === "no_speech" || (r.out.status === "requires_review" && !r.out.assessed), r.out.status);
  check(checks, "«no speech» rests on evidence", r.out.status !== "no_speech" || r.out.evidence.length >= 2, r.out.evidence);
});

await runCase("V07", "Silent video: server measures the WAV as silent, checks the original WebM with Gemini → «no speech»", "LIVE", async (checks, info) => {
  const r = await videoCase("silent", fullChain(), { original: { file: "silent.webm", type: "video/webm", name: "original.webm" }, duration: 6 });
  videoInfo(info, r);
  check(checks, "«no speech» (assessed)", r.out.status === "no_speech" && r.out.assessed, r.out.status);
  check(checks, "server-side silence evidence recorded", r.out.evidence.includes("client_wav_silent"), r.out.evidence);
  check(checks, "the original container was double-checked", r.out.source === "original");
});

await runCase("V08", "Video without an audio track → «no audio track» from the container, no provider call", "DETERMINISTIC (no paid call)", async (checks, info) => {
  const before = budget.requests;
  const r = await videoCase("no-audio", fullChain(), { original: { file: repoFile("backend/tests/fixtures/audio/no-audio-ar.webm"), type: "video/webm", name: "original.webm" }, duration: 12 });
  videoInfo(info, r);
  check(checks, "«no audio track»", r.out.status === "no_audio_track" && r.out.audioMode === "no_audio", r.out.status);
  check(checks, "no provider request", budget.requests === before);
}, "DETERMINISTIC VERIFIED");

await runCase("V09", "Corrupted media (unreadable bytes, browser extraction failed) → «provider failed», never «no speech»", "LIVE", async (checks, info) => {
  const r = await videoCase("garbage", [gPrimary(), whisperLink()], { original: { file: "garbage.webm", type: "video/webm", name: "original.webm" }, duration: 10 });
  videoInfo(info, r);
  check(checks, "not «no speech» and not a transcript", !["no_speech", "completed", "partial"].includes(r.out.status), r.out.status);
  check(checks, "speech marked as not assessed", !r.out.assessed || r.out.status === "no_audio_track", r.out.status);
});

await runCase("V10", "Gemini failure (both models, injected 503) → OpenAI Whisper fallback transcribes the WAV", "INJECTED 503 + LIVE fallback", async (checks, info) => {
  const r = await videoCase("saudi-dialect", [G(M.gemini, geminiInjected(M.gemini, "503")), G(M.geminiFallback, geminiInjected(M.geminiFallback, "503")), whisperLink()], { duration: 22 });
  videoInfo(info, r);
  check(checks, "transcribed by OpenAI Whisper", r.out.provider === "openai" && r.out.model === M.whisper, info.provider);
  check(checks, "speech transcribed with timestamps", SPEECH_STATES.includes(r.out.status) && timedOk(r.out.segments, 23), r.out.status);
  check(checks, "Whisper minutes recorded in the ledger", (r.ledger.toJSON().audioSeconds[M.whisper] ?? 0) > 0);
});

await runCase("V11", "Gemini primary failure (injected 503) → Gemini alternative model transcribes", "INJECTED 503 + LIVE fallback", async (checks, info) => {
  const r = await videoCase("clear-speech", [G(M.gemini, geminiInjected(M.gemini, "503")), gAlt(), whisperLink()], { duration: 13 });
  videoInfo(info, r);
  check(checks, "transcribed by the Gemini alternative model", r.out.provider === "gemini" && r.out.model === M.geminiFallback, info.provider);
  check(checks, "speech transcribed", SPEECH_STATES.includes(r.out.status), r.out.status);
});

await runCase("V12", "MOV upload, browser extraction failed: original sent to Gemini as video/mov (storage type octet-stream)", "LIVE", async (checks, info) => {
  const r = await videoCase("saudi-mp4", [gPrimary(), whisperLink()], { wav: null, probe: null, original: { file: "saudi.mp4", type: "application/octet-stream", name: "original.mov" }, duration: 12 });
  videoInfo(info, r);
  check(checks, "transcribed from the original container", r.out.source === "original" && SPEECH_STATES.includes(r.out.status), r.out.status);
  check(checks, "Gemini read the QuickTime container", r.out.provider === "gemini", info.provider);
});

await runCase("V13", "MP4 original to OpenAI Whisper (video/mp4 accepted by the transcriptions endpoint)", "LIVE", async (checks, info) => {
  const r = await videoCase("saudi-mp4", [whisperLink()], { wav: null, probe: null, original: { file: "saudi.mp4", type: "video/mp4", name: "original.mp4" }, duration: 12 });
  videoInfo(info, r);
  check(checks, "Whisper transcribed the MP4 container", r.out.provider === "openai" && SPEECH_STATES.includes(r.out.status), r.out.status);
});

// ------------------------------------------------------------------------------------------------- report
const outDir = path.resolve(here, "results/live");
fs.mkdirSync(outDir, { recursive: true });
const file = path.join(outDir, `live-verify-${DRY ? "dry-" : ""}${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
const summary = {
  at: new Date().toISOString(), mode: DRY ? "DRY RUN (MOCK, no network)" : "LIVE",
  caps: { max_usd: MAX_USD, max_requests: MAX_REQUESTS, max_output_tokens_per_request: MAX_OUT },
  models: M, chain: cfg.chain,
  totals: {
    requests: budget.requests, live_attempts: budget.attempts.filter((a) => a.mode === "LIVE").length,
    injected_attempts: budget.attempts.filter((a) => a.mode === "INJECTED").length, mock_attempts: budget.attempts.filter((a) => a.mode === "MOCK").length,
    actual_cost_usd: Number(budget.spentActual.toFixed(6)), conservative_cost_usd: Number(budget.spentWorst.toFixed(6)), unknown_cost_attempts: budget.unknownCost,
    planned_worst_case_usd: Number(budget.attempts.reduce((s, a) => s + a.worst_case_usd, 0).toFixed(4)),
    prior_runs_usd: PRIOR_USD,
    cumulative_conservative_usd: Number((PRIOR_USD + budget.spentWorst).toFixed(6)),
    by_provider: Object.fromEntries(["gemini", "openai"].map((p) => [p, Number(budget.attempts.filter((a) => a.provider === p && a.mode === "LIVE").reduce((s, a) => s + (a.cost_usd ?? 0), 0).toFixed(6))])),
  },
  stopped: budget.stopped,
  verdicts: Object.fromEntries(results.map((r) => [r.id, r.verdict])),
  cases: results, attempts: budget.attempts,
};
fs.writeFileSync(file, JSON.stringify(summary, null, 2));
console.log(`\n${"=".repeat(100)}\n${summary.mode}: ${results.filter((r) => r.verdict.endsWith("VERIFIED")).length}/${results.length} verified; stopped: ${budget.stopped ?? "no"}`);
for (const r of results) console.log(`  ${r.id.padEnd(4)} ${r.verdict.padEnd(22)} $${r.cost_usd.toFixed(5)} ${String(r.requests).padStart(2)} req  ${r.title}`);
console.log(`requests ${budget.requests}/${MAX_REQUESTS} · actual $${budget.spentActual.toFixed(5)} · conservative $${budget.spentWorst.toFixed(5)} / $${MAX_USD} · planned worst case $${summary.totals.planned_worst_case_usd}`);
console.log(`cumulative (earlier runs + this run, conservative): $${summary.totals.cumulative_conservative_usd.toFixed(5)} of $${MAX_USD}`);
console.log(`result file: ${path.relative(path.resolve(here, ".."), file)}`);
