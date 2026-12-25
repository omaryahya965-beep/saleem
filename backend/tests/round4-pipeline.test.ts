// Round 4 (AI processing performance): what may run side by side, and what must not change because of it.
// Every provider is mocked: no request leaves the machine.
import { describe, expect, it, vi } from "vitest";
import type { GenerateContentResponse } from "@google/genai";
import { ANALYSIS_DEADLINE_MS, BATCH_MEDIA_CHARS, ChainAnalysisEngine, FRAME_CONCURRENCY, mapLimit } from "../supabase/functions/_shared/providers/analysis.ts";
import { CircuitBreaker } from "../supabase/functions/_shared/providers/breaker.ts";
import { attemptTimeout, FALLBACK_ATTEMPT_MS, ProviderChain, REQUEST_TIMEOUT_MS, TRANSCRIBE_ATTEMPT_MS } from "../supabase/functions/_shared/providers/chain.ts";
import { GeminiAdapter } from "../supabase/functions/_shared/providers/gemini.ts";
import { Ledger } from "../supabase/functions/_shared/providers/ledger.ts";
import { buildUserPromptV2, modelRules, systemPrompt, SYSTEM_PROMPT_V2 } from "../supabase/functions/_shared/providers/prompt.ts";
import { ProviderError, type AnalysisEngine, type ProviderAdapter } from "../supabase/functions/_shared/providers/types.ts";
import { buildContext } from "../supabase/functions/_shared/pipeline/context.ts";
import { analysisProfile, PROMPT_VERSION, promptVersion, SchemaError } from "../supabase/functions/_shared/pipeline/schema.ts";
import { ANALYSIS_SCHEMA_V2, ANALYSIS_SCHEMA_V2_COMPACT, validateAnalysisV2 } from "../supabase/functions/_shared/pipeline/schema-v2.ts";
import { runTranscription } from "../supabase/functions/_shared/pipeline/transcription.ts";
import type { RuleRow, SubmissionData } from "../supabase/functions/_shared/types.ts";

const ok = (body: unknown): GenerateContentResponse =>
  ({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify(body) }] } }], usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 20 } }) as unknown as GenerateContentResponse;
const ANSWER = { schema_version: 2, classification: { is_advertisement: "yes", language: "ar", detected_product_type: null }, signals: [], ocr: [], rule_results: [], findings: [], claims_detected: [] };
type Sent = { contents: { parts: { text?: string; inlineData?: { data: string } }[] }[]; config: { responseJsonSchema: { required: string[] }; systemInstruction: string } };
const chainOf = (generate: (r: Sent) => Promise<GenerateContentResponse>) =>
  new ProviderChain([new GeminiAdapter("test-key", "gemini-3.6-flash", { generate: generate as never })], { sleep: async () => {}, breaker: new CircuitBreaker() });
const ORIGIN = "http://127.0.0.1:54421";
const frame = (i: number) => ({ t: i, url: `${ORIGIN}/storage/v1/object/sign/media/u/s/frames/${i}.jpg?token=x` });
const submission = { id: "s1", kind: "video", caption: "إعلان", text_content: null } as unknown as SubmissionData;
const ctx = buildContext({ submission: { kind: "video", caption: "إعلان", text_content: null } as never, promotion: null, product: null, orgSettings: null, packs: [], orgPacks: [] });
const req = (n: number) => ({ submission, ctx, segments: [], rules: [], frames: Array.from({ length: n }, (_, i) => frame(i)), duration: n });
const indexOf = (url: string) => Number(/frames\/(\d+)\.jpg/.exec(url)![1]);
const jpeg = (bytes: Uint8Array) => new Response(bytes as BodyInit, { headers: { "content-type": "image/jpeg" } });

describe("frames are loaded side by side", () => {
  it("mapLimit keeps the order and never exceeds the limit", async () => {
    let now = 0, most = 0;
    const out = await mapLimit([5, 1, 4, 2, 3], 2, async (x) => {
      most = Math.max(most, ++now);
      await new Promise((r) => setTimeout(r, x));
      now--;
      return x * 10;
    });
    expect(out).toEqual([50, 10, 40, 20, 30]);
    expect(most).toBe(2);
  });

  it("the model receives every frame once, in time order, however the downloads finish", async () => {
    let now = 0, most = 0;
    const fetcher = vi.fn(async (url: string) => {
      most = Math.max(most, ++now);
      const i = indexOf(url);
      await new Promise((r) => setTimeout(r, (20 - i) % 7));
      now--;
      return jpeg(new Uint8Array([i]));
    });
    let sent: Sent | null = null;
    const engine = new ChainAnalysisEngine(chainOf(async (r) => { sent = r; return ok(ANSWER); }), { storageUrl: ORIGIN, fetch: fetcher as never });
    const r = await engine.analyzeV2(req(20));
    expect(most).toBe(FRAME_CONCURRENCY);
    expect(sent!.contents[0]!.parts.flatMap((p) => (p.inlineData ? [Buffer.from(p.inlineData.data, "base64")[0]] : []))).toEqual([...Array(20).keys()]);
    expect(r).toMatchObject({ framesAnalyzed: 20, frameTimes: [...Array(20).keys()] });
  });

  it("frames fetched ahead are not fetched again; one that failed ahead is", async () => {
    const seen = new Map<number, number>();
    const fetcher = vi.fn(async (url: string) => {
      const i = indexOf(url);
      seen.set(i, (seen.get(i) ?? 0) + 1);
      return i === 1 && seen.get(1) === 1 ? new Response("", { status: 503 }) : jpeg(new Uint8Array([i]));
    });
    const engine = new ChainAnalysisEngine(chainOf(async () => ok(ANSWER)), { storageUrl: ORIGIN, fetch: fetcher as never });
    engine.prefetchFrames(req(3).frames);
    const r = await engine.analyzeV2(req(3));
    expect(r.framesAnalyzed).toBe(3);
    expect([...seen]).toEqual([[0, 1], [1, 2], [2, 1]]);
  });
});

describe("batches of a very large clip run side by side", () => {
  // 40 frames of 500 KB: more than one request of inline media.
  const big = async (url: string) => { const b = new Uint8Array(500 * 1024); b[0] = indexOf(url); return jpeg(b); };
  const batches = Math.ceil((40 * 500 * 1024 * 4) / 3 / BATCH_MEDIA_CHARS);

  it("every frame is covered once and the budget still bounds the whole analysis", async () => {
    let now = 0, most = 0;
    const engine = new ChainAnalysisEngine(chainOf(async () => { most = Math.max(most, ++now); await new Promise((r) => setTimeout(r, 20)); now--; return ok(ANSWER); }), { storageUrl: ORIGIN, fetch: big as never });
    const r = await engine.analyzeV2(req(40));
    expect(batches).toBeGreaterThan(1);
    expect(r).toMatchObject({ batches, batchesFailed: 0, framesAnalyzed: 40 });
    expect(r.frameTimes).toEqual([...Array(40).keys()]);
    expect(most).toBe(2);
    expect(ANALYSIS_DEADLINE_MS).toBe(120_000);
  });

  it("when one batch fails for good, the request already sent is in the ledger (cost, metering) and no other is sent", async () => {
    const ledger = new Ledger();
    let n = 0;
    const engine = new ChainAnalysisEngine(chainOf(async () => {
      if (n++ === 0) throw Object.assign(new Error("API key not valid"), { status: 400 });
      await new Promise((r) => setTimeout(r, 30));
      return ok(ANSWER);
    }), { storageUrl: ORIGIN, fetch: big as never });
    await expect(engine.analyzeV2(req(40), ledger)).rejects.toMatchObject({ info: { code: "invalid_key" } });
    expect(batches).toBe(3);
    expect(n).toBe(2);
    expect(ledger.trace.filter((t) => t.ok)).toHaveLength(1);
    expect(ledger.tokens().input).toBe(100);
  });
});

describe("a provider that hangs", () => {
  it("a transcription attempt ends early only while another link can answer", () => {
    const budget = 2 * REQUEST_TIMEOUT_MS;
    expect(attemptTimeout(budget, 2, TRANSCRIBE_ATTEMPT_MS)).toBe(TRANSCRIBE_ATTEMPT_MS);
    expect(attemptTimeout(budget, 0, TRANSCRIBE_ATTEMPT_MS)).toBe(REQUEST_TIMEOUT_MS);
    expect(attemptTimeout(budget, 2)).toBe(REQUEST_TIMEOUT_MS); // analysis: unchanged
  });

  it("a silent fallback model is asked again in time, and gets the whole rest when there is no time for that", async () => {
    let clock = 0;
    const given: [string, number][] = [];
    const link = (provider: string, model: string, answer: (n: number, ms: number) => string | null) => {
      let n = 0;
      return { provider, model, canGenerate: true, canTranscribe: false, accepts: () => true, transcribes: () => false,
        generate: async (_r: unknown, _p: unknown, ms: number) => {
          given.push([model, ms]);
          const text = answer(++n, ms);
          if (text === null) clock += ms; // hangs until it is given up
          if (text === null || !text) throw new ProviderError("x", true, undefined, { code: text === null ? "provider_down" : "overloaded", status: null, type: null, requestId: null, detail: "x" });
          return { text, usage: { input_tokens: 1, output_tokens: 1 } };
        }, transcribe: () => Promise.reject(new Error("no")) } as unknown as ProviderAdapter;
    };
    const ask = (deadline: number, provider = "gemini", rounds = 2) => new ProviderChain([link("gemini", "primary", () => ""), link(provider, "fallback", (n) => (n === 1 ? null : '{"a":1}'))], { sleep: async (ms) => { clock += ms; }, now: () => clock, breaker: new CircuitBreaker(() => clock) })
      .generate({ operation: "analysis", system: "s", parts: [{ text: "q" }], parse: (x) => x, deadline, rounds } as never);
    await ask(120_000);
    expect(given.map(([m]) => m)).toEqual(["primary", "fallback", "primary", "fallback"]);
    expect(given[1]![1]).toBe(FALLBACK_ATTEMPT_MS);
    expect(given[3]![1]).toBeGreaterThan(60_000);
    expect(clock).toBeLessThan(FALLBACK_ATTEMPT_MS + 4_000);
    clock = 0; given.length = 0;
    await ask(60_000).catch(() => {});
    expect(given[1]![1]).toBe(60_000);
    // Another provider was not measured to hang, and without a second round there is no second try.
    for (const other of [["openai", 2], ["gemini", 1]] as const) {
      clock = 0; given.length = 0;
      await ask(120_000, ...other).catch(() => {});
      expect(given[1]![1]).toBe(REQUEST_TIMEOUT_MS);
    }
  });
});

describe("the transcript of the same audio is reused inside one advertisement", () => {
  const wav = (() => {
    const n = 6 * 16_000, b = new Uint8Array(44 + n * 2), v = new DataView(b.buffer);
    [..."RIFF"].forEach((c, i) => (b[i] = c.charCodeAt(0))); [..."WAVEfmt "].forEach((c, i) => (b[8 + i] = c.charCodeAt(0))); [..."data"].forEach((c, i) => (b[36 + i] = c.charCodeAt(0)));
    v.setUint32(4, 36 + n * 2, true); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 16_000, true); v.setUint32(28, 32_000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); v.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(9000 * Math.sin(i / 14) * (Math.floor(i / 4000) % 2)), true);
    return b;
  })();
  const sha = async () => Buffer.from(await crypto.subtle.digest("SHA-256", wav)).toString("hex");
  const run = (transcribe: AnalysisEngine["transcribe"], reuse?: (h: string) => Promise<never>) =>
    runTranscription({
      audioPath: "u/s/audio.wav", filePath: "u/s/original.mp4", probe: { has_audio: true, verdict: "speech_likely", speech_score: 0.9 }, duration: 6,
      engine: { name: "chain", transcribe } as unknown as AnalysisEngine, ledger: new Ledger(), download: async () => new Blob([wav]), reuse,
    });
  const heard = { full_text: "نص", segments: [], scored: [{ start: 0, end: 5, text: "إعلان مدفوع مع متجر نخلة" }], provider: "gemini", model: "gemini-3.6-flash", seconds: 6, requires_human_review: false };

  it("asks with the hash of the stored bytes, and pays for no transcription when it is known", async () => {
    const transcribe = vi.fn();
    const segments = [{ start: 0, end: 5, text: "إعلان مدفوع" }];
    const reuse = vi.fn(async () => ({ segments, provider: "gemini", model: "gemini-3.6-flash", seconds: 0 }));
    const out = await run(transcribe, reuse as never);
    expect(reuse).toHaveBeenCalledWith(await sha());
    expect(transcribe).not.toHaveBeenCalled();
    expect(out).toMatchObject({ status: "completed", assessed: true, audioMode: "speech", segments, seconds: 0, store: true, reason: "reused_same_audio" });
  });

  it.each([["nothing is known", async () => null], ["the lookup fails", async () => { throw new Error("db"); }]])("transcribes when %s, and records the hash", async (_n, reuse) => {
    const transcribe = vi.fn(async () => heard);
    const out = await run(transcribe as never, reuse as never);
    expect(transcribe).toHaveBeenCalledTimes(1);
    expect(out).toMatchObject({ status: "completed", audio_sha256: await sha() });
  });
});

describe("compact answers (ANALYSIS_PROFILE=compact) keep the full coverage", () => {
  const rule = (code: string, check_kind = "llm") => ({ code, title_ar: "ع", title_en: "E", check_kind, default_severity: "warning", llm_instructions: `check ${code}`, review_state: "active", is_active: true }) as unknown as RuleRow;
  const rules = [rule("COM-01"), rule("MAW-02", "hybrid"), rule("DET-01", "deterministic")];

  it("is off unless it is asked for, and is recorded on the run", () => {
    expect(analysisProfile(() => undefined)).toBe("standard");
    expect(analysisProfile(() => "anything")).toBe("standard");
    expect(promptVersion("standard")).toBe(PROMPT_VERSION);
    expect(promptVersion("compact")).not.toBe(PROMPT_VERSION);
    expect(systemPrompt("standard")).toBe(SYSTEM_PROMPT_V2);
  });

  it("asks about exactly the same rules, context and advertisement", () => {
    const [a, b] = (["standard", "compact"] as const).map((p) => buildUserPromptV2(submission, ctx, [{ start: 0, end: 1, text: "كلام" }], rules, [0, 1], { index: 0, total: 1 }, p));
    const lines = (s: string) => s.split("\n").filter(Boolean).sort();
    expect(lines(b!)).toEqual(lines(a!));
    expect(b!.indexOf("Rules to evaluate:")).toBe(0);
    for (const r of modelRules(rules)) expect(b).toContain(`- ${r.code} · `);
    const removed = SYSTEM_PROMPT_V2.split("\n").filter((l) => !systemPrompt("compact").includes(l));
    expect(removed).toHaveLength(1);
  });

  it("reads listed codes as passed; a rule in neither list stays unanswered; a finding always wins", () => {
    const { rule_results: _r, ...rest } = ANSWER;
    const finding = { rule_code: "COM-01", finding_type: "potential_risk", severity: "warning", confidence: 0.5, evidence: { modality: "caption", quote: "إعلان", t_start: null, t_end: null, page: null }, explanation_ar: "ا", explanation_en: "a", missing_information_ar: null, suggested_fix_ar: "ا", suggested_fix_en: "a" };
    const out = validateAnalysisV2({ ...rest, findings: [finding], rule_results: [{ rule_code: "SFDA-1", outcome: "unable_to_verify", reason: "not visible" }], passed_rules: ["maw-02", "COM-01", "SFDA-1", "MAW-02"] }, null);
    expect(out.rule_results).toEqual([{ rule_code: "SFDA-1", outcome: "unable_to_verify", reason: "not visible" }, { rule_code: "MAW-02", outcome: "passed", reason: "" }]);
    expect(() => validateAnalysisV2({ ...ANSWER, passed_rules: [1] }, null)).toThrow(SchemaError);
  });

  it("the engine sends the matching schema and instruction", async () => {
    const sent: Sent[] = [];
    const chain = () => chainOf(async (r) => { sent.push(r); return ok(sent.length === 1 ? ANSWER : { ...ANSWER, passed_rules: ["COM-01"] }); });
    await new ChainAnalysisEngine(chain()).analyzeV2({ ...req(0), rules });
    const r = await new ChainAnalysisEngine(chain(), {}, "compact").analyzeV2({ ...req(0), rules });
    expect(sent.map((s) => s.config.responseJsonSchema.required)).toEqual([[...ANALYSIS_SCHEMA_V2.required], [...ANALYSIS_SCHEMA_V2_COMPACT.required]]);
    expect(sent[1]!.config.systemInstruction).toContain("passed_rules");
    expect(r.output!.rule_results).toEqual([{ rule_code: "COM-01", outcome: "passed", reason: "" }]);
  });
});
