// D233/D234 — provider chain (Gemini → Gemini fallback → OpenAI), metering, evidence grounding, rule outcomes.
// Every provider is mocked: no request leaves the machine. Numbers refer to the owner's test list (spec §28F).
import { describe, expect, it, vi } from "vitest";
import type { GenerateContentResponse } from "@google/genai";
import { ProviderChain } from "../supabase/functions/_shared/providers/chain.ts";
import { CircuitBreaker } from "../supabase/functions/_shared/providers/breaker.ts";
import { GeminiAdapter, thinkingLevel } from "../supabase/functions/_shared/providers/gemini.ts";
import { OpenAIAdapter, OpenAITranscriber, strictSchema } from "../supabase/functions/_shared/providers/openai.ts";
import { ChainAnalysisEngine, packFrames, type LoadedFrame } from "../supabase/functions/_shared/providers/analysis.ts";
import { aiChain, analysisEngine, providerConfig } from "../supabase/functions/_shared/providers/index.ts";
import { Ledger } from "../supabase/functions/_shared/providers/ledger.ts";
import { ProviderError, type ProviderAdapter } from "../supabase/functions/_shared/providers/types.ts";
import { SchemaError } from "../supabase/functions/_shared/pipeline/schema.ts";
import { reserve, settle, refusalCode } from "../supabase/functions/_shared/usage.ts";
import { groundFinding, quoteFound } from "../supabase/functions/_shared/pipeline/grounding.ts";
import { scrubCitations } from "../supabase/functions/_shared/pipeline/citations.ts";
import { effectiveStatus, isEvaluated } from "../supabase/functions/_shared/rules/status.ts";
import { evaluate } from "../supabase/functions/_shared/pipeline/evaluate.ts";
import { buildContext, extractTexts } from "../supabase/functions/_shared/pipeline/context.ts";
import type { ModelOutputV2 } from "../supabase/functions/_shared/pipeline/schema-v2.ts";
import type { DraftFinding, RuleRow, SubmissionData } from "../supabase/functions/_shared/types.ts";

// ---------- helpers ----------
const noSleep = { sleep: async () => {}, breaker: new CircuitBreaker() };
const fresh = () => ({ sleep: async () => {}, breaker: new CircuitBreaker() });
const ok = (text: string, finish = "STOP"): GenerateContentResponse =>
  ({ candidates: [{ finishReason: finish, content: { parts: [{ text }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 } }) as unknown as GenerateContentResponse;
const gErr = (status: number, message: string) => Object.assign(new Error(message), { status });
const JSON_REQ = {
  operation: "ask" as const, system: "s", parts: [{ text: "q" }],
  schema: { type: "object", properties: { a: { type: "number" } }, required: ["a"] },
  parse: (raw: unknown) => {
    const a = (raw as { a?: unknown })?.a;
    if (typeof a !== "number") throw new SchemaError("a must be a number");
    return a;
  },
};
const gemini = (model: string, generate: GeminiAdapter extends never ? never : (r: unknown) => Promise<GenerateContentResponse>) =>
  new GeminiAdapter("test-key", model, { generate: generate as never });
const openaiJson = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const openaiOk = (text: string) => openaiJson({ status: "completed", output_text: text, output: [], usage: { input_tokens: 7, output_tokens: 3 } });

// ---------- 1–11, 13, 19, 20: failover behaviour ----------
describe("provider chain failover", () => {
  it("1. Gemini succeeds: one attempt, no fallback, usage recorded", async () => {
    const chain = new ProviderChain([gemini("gemini-3.6-flash", async () => ok('{"a":1}'))], fresh());
    const r = await chain.generate(JSON_REQ);
    expect(r).toMatchObject({ data: 1, provider: "gemini", model: "gemini-3.6-flash", attempts: 1, fallback: false });
    expect(r.usage.input_tokens).toBe(10);
  });

  it("2/6. Gemini primary overloaded (503) → Gemini alternative model answers", async () => {
    const primary = vi.fn(async () => { throw gErr(503, "UNAVAILABLE: high demand"); });
    const chain = new ProviderChain([gemini("gemini-3.6-flash", primary), gemini("gemini-3.1-flash-lite", async () => ok('{"a":2}'))], fresh());
    const r = await chain.generate(JSON_REQ);
    expect(r).toMatchObject({ data: 2, model: "gemini-3.1-flash-lite", fallback: true, attempts: 2 });
    expect(r.trace.map((t) => [t.model, t.ok, t.failure])).toEqual([["gemini-3.6-flash", false, "overloaded"], ["gemini-3.1-flash-lite", true, null]]);
  });

  it("3. Gemini unavailable on both models → OpenAI answers (Responses API, strict JSON schema)", async () => {
    const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      expect(body.text.format).toMatchObject({ type: "json_schema", strict: true });
      return openaiOk('{"a":3}');
    });
    const down = async () => { throw gErr(500, "internal"); };
    const chain = new ProviderChain([gemini("gemini-3.6-flash", down), gemini("gemini-3.1-flash-lite", down), new OpenAIAdapter("sk-test-key-1234567890", "gpt-6.1-sol", { fetch: fetcher as never })], fresh());
    const r = await chain.generate(JSON_REQ);
    expect(r).toMatchObject({ data: 3, provider: "openai", fallback: true, attempts: 3 });
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it("4. daily quota exhausted on the primary → that model is skipped, the next one answers at once", async () => {
    const primary = vi.fn(async () => { throw gErr(429, "RESOURCE_EXHAUSTED: You exceeded your current quota"); });
    const sleep = vi.fn(async () => {});
    const chain = new ProviderChain([gemini("gemini-3.6-flash", primary), gemini("gemini-3.1-flash-lite", async () => ok('{"a":4}'))], { sleep, breaker: new CircuitBreaker() });
    const r = await chain.generate(JSON_REQ);
    expect(r.trace[0]!.failure).toBe("insufficient_quota");
    expect(r.data).toBe(4);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("5. per-minute rate limit (429) is transient: next link at once, the model may be retried in a later round", async () => {
    let calls = 0;
    const primary = async () => { calls++; if (calls === 1) throw gErr(429, "Quota exceeded for quota metric per minute"); return ok('{"a":5}'); };
    const chain = new ProviderChain([gemini("gemini-3.6-flash", primary)], fresh());
    const r = await chain.generate(JSON_REQ);
    expect(r.trace[0]!.failure).toBe("rate_limited");
    expect(r).toMatchObject({ data: 5, attempts: 2, fallback: false });
  });

  it("7. a request that never answers times out and fails over", async () => {
    const hang = () => new Promise<GenerateContentResponse>(() => {});
    const now = { t: 0 };
    const chain = new ProviderChain([gemini("gemini-3.6-flash", hang), gemini("gemini-3.1-flash-lite", async () => ok('{"a":7}'))], fresh());
    vi.useFakeTimers();
    try {
      const p = chain.generate({ ...JSON_REQ, deadline: Date.now() + 200_000 });
      await vi.advanceTimersByTimeAsync(90_000);
      const r = await p;
      expect(r.trace[0]!.failure).toBe("provider_down");
      expect(r.data).toBe(7);
    } finally {
      vi.useRealTimers();
    }
    void now;
  });

  it("8. missing Gemini key: Gemini is not in the chain; invalid key skips every Gemini model and goes to OpenAI", async () => {
    expect(aiChain((k) => ({ OPENAI_API_KEY: "sk-test-key-1234567890" })[k])!.links.map((l) => l.provider)).toEqual(["openai", "openai"]);
    expect(aiChain(() => undefined)).toBeNull();
    const fallbackModel = vi.fn(async () => ok('{"a":0}'));
    const chain = new ProviderChain([
      gemini("gemini-3.6-flash", async () => { throw gErr(400, "API key not valid. Please pass a valid API key. API_KEY_INVALID"); }),
      gemini("gemini-3.1-flash-lite", fallbackModel),
      new OpenAIAdapter("sk-test-key-1234567890", "gpt-6.1-sol", { fetch: (async () => openaiOk('{"a":8}')) as never }),
    ], fresh());
    const r = await chain.generate(JSON_REQ);
    expect(r).toMatchObject({ data: 8, provider: "openai" });
    expect(fallbackModel).not.toHaveBeenCalled();
  });

  it("9. malformed structured output: one corrective re-prompt on the same model, then the next link", async () => {
    const bad = vi.fn(async () => ok("not json at all"));
    const chain = new ProviderChain([gemini("gemini-3.6-flash", bad), gemini("gemini-3.1-flash-lite", async () => ok('{"a":9}'))], fresh());
    const r = await chain.generate(JSON_REQ);
    expect(bad).toHaveBeenCalledTimes(2);
    expect(r.trace.map((t) => t.failure)).toEqual(["schema", "schema", null]);
    expect(r.data).toBe(9);
  });

  it("10/11. OpenAI fallback unavailable and Gemini down: a typed provider error, never a fabricated result", async () => {
    const chain = new ProviderChain([
      gemini("gemini-3.6-flash", async () => { throw gErr(503, "UNAVAILABLE"); }),
      new OpenAIAdapter("sk-test-key-1234567890", "gpt-6.1-sol", { fetch: (async () => openaiJson({ error: { message: "server error" } }, 502)) as never }),
    ], fresh());
    const err = await chain.generate({ ...JSON_REQ, rounds: 1 }).catch((e) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect(err.info.code).toMatch(/overloaded|provider_down/);
  });

  it("13. attempts are bounded (maxAttempts) and rounds back off without exceeding the deadline", async () => {
    const down = vi.fn(async () => { throw gErr(503, "UNAVAILABLE"); });
    const sleep = vi.fn(async () => {});
    const chain = new ProviderChain([gemini("gemini-3.6-flash", down), gemini("gemini-3.1-flash-lite", down)], { sleep, breaker: new CircuitBreaker() });
    await expect(chain.generate({ ...JSON_REQ, maxAttempts: 3, rounds: 5 })).rejects.toBeInstanceOf(ProviderError);
    expect(down).toHaveBeenCalledTimes(3);
  });

  it("19. unsupported capability: a link that cannot take the media is skipped; none left → unsupported_capability", async () => {
    const req = { ...JSON_REQ, parts: [{ text: "x" }, { media: { mime: "audio/wav", data: "AAAA" } }] };
    const openaiOnly = new ProviderChain([new OpenAIAdapter("sk-test-key-1234567890", "gpt-6.1-sol", { fetch: (async () => openaiOk('{"a":1}')) as never })], fresh());
    const err = await openaiOnly.generate(req).catch((e) => e);
    expect(err.info?.code).toBe("unsupported_capability");
    const withGemini = new ProviderChain([new OpenAIAdapter("sk-test-key-1234567890", "gpt-6.1-sol"), gemini("gemini-3.6-flash", async () => ok('{"a":19}'))], fresh());
    expect((await withGemini.generate(req)).data).toBe(19);
  });

  it("20. a safety refusal is final: the same content is never sent to another provider", async () => {
    const openai = vi.fn(async () => openaiOk('{"a":1}'));
    const chain = new ProviderChain([
      gemini("gemini-3.6-flash", async () => ok("", "SAFETY")),
      new OpenAIAdapter("sk-test-key-1234567890", "gpt-6.1-sol", { fetch: openai as never }),
    ], fresh());
    const err = await chain.generate(JSON_REQ).catch((e) => e);
    expect(err.info.code).toBe("safety_blocked");
    expect(openai).not.toHaveBeenCalled();
    // OpenAI's own refusal is also final.
    const oa = new OpenAIAdapter("sk-test-key-1234567890", "gpt-6.1-sol", {
      fetch: (async () => openaiJson({ status: "completed", output: [{ type: "message", content: [{ type: "refusal", refusal: "no" }] }], usage: {} })) as never,
    });
    expect((await new ProviderChain([oa], fresh()).generate(JSON_REQ).catch((e) => e)).info.code).toBe("safety_blocked");
  });

  it("circuit breaker: a link failing repeatedly is skipped for a cooldown instead of being tried on every request", async () => {
    const breaker = new CircuitBreaker();
    const down = vi.fn(async () => { throw gErr(503, "UNAVAILABLE"); });
    const backup = async () => ok('{"a":1}');
    const links = () => [gemini("gemini-3.6-flash", down), gemini("gemini-3.1-flash-lite", backup)];
    for (let i = 0; i < 4; i++) await new ProviderChain(links(), { sleep: async () => {}, breaker }).generate({ ...JSON_REQ, rounds: 1 });
    expect(down.mock.calls.length).toBeLessThan(4);
  });

  it("config: the chain order and models come from env; secrets are never part of the config", () => {
    const env = (k: string) => ({ GEMINI_API_KEY: "AIzaTEST", GEMINI_MODEL: "gemini-3.6-flash", GEMINI_FALLBACK_MODEL: "gemini-3.1-flash-lite", OPENAI_API_KEY: "sk-test-key-1234567890", AI_PROVIDER_CHAIN: "gemini,openai" })[k];
    const c = providerConfig(env);
    expect(JSON.stringify(c)).not.toMatch(/AIzaTEST|sk-test/);
    expect(aiChain(env)!.links.map((l) => `${l.provider}:${l.model}`)).toEqual([
      "gemini:gemini-3.6-flash", "gemini:gemini-3.1-flash-lite", "openai:gpt-6.1-sol", "openai:whisper-1",
    ]);
    expect(thinkingLevel("high")).toBe("HIGH");
    expect(thinkingLevel("max")).toBe("LOW");
  });

  it("OpenAI strict schema: every object closed, optional properties become required + nullable", () => {
    const s = strictSchema({ type: "object", properties: { a: { type: "string" }, b: { type: "number" } }, required: ["a"] }) as Record<string, unknown>;
    expect(s).toMatchObject({ additionalProperties: false, required: ["a", "b"] });
  });
});

// ---------- 15: transcription fallback ----------
describe("transcription", () => {
  const wav = new Blob([new Uint8Array(2048)], { type: "audio/wav" });
  it("15. Gemini transcription fails → OpenAI Whisper (segment timestamps) transcribes, uncertainty preserved", async () => {
    const whisper = new OpenAITranscriber("sk-test-key-1234567890", "whisper-1", {
      fetch: (async () => openaiJson({
        text: "اعلان مدفوع", duration: 4,
        segments: [{ start: 0, end: 2, text: "إعلان مدفوع", avg_logprob: -0.1, no_speech_prob: 0.01, compression_ratio: 1.2 },
          { start: 2, end: 4, text: "ربما", avg_logprob: -1.4, no_speech_prob: 0.2, compression_ratio: 1.1 }],
      })) as never,
    });
    const chain = new ProviderChain([gemini("gemini-3.6-flash", async () => { throw gErr(503, "UNAVAILABLE"); }), whisper], fresh());
    const r = await chain.transcribe(wav, "audio.wav");
    expect(r).toMatchObject({ provider: "openai", model: "whisper-1", fallback: true, requires_human_review: true });
    expect(r.segments[1]).toMatchObject({ uncertain: true });
  });

  it("Gemini accepts the original video container when the browser could not extract a WAV; OpenAI generation links never transcribe", async () => {
    const g = gemini("gemini-3.6-flash", async () => ok('{"segments":[{"start":0,"end":1,"text":"مرحبا"}],"requires_human_review":false}'));
    expect(g.transcribes("video/mp4")).toBe(true);
    expect(new OpenAIAdapter("sk-test-key-1234567890").canTranscribe).toBe(false);
    const r = await new ProviderChain([g], fresh()).transcribe(new Blob([new Uint8Array(100)], { type: "video/mp4" }), "clip.mp4");
    expect(r.segments).toEqual([{ start: 0, end: 1, text: "مرحبا" }]);
  });

  it("an unreadable container is a permanent input error (bad_request): no retry, no fallback", async () => {
    const g = gemini("gemini-3.6-flash", async () => { throw gErr(400, "Unsupported MIME type"); });
    const whisper = vi.fn();
    const chain = new ProviderChain([g, new OpenAITranscriber("sk-test-key-1234567890", "whisper-1", { fetch: whisper as never })], fresh());
    const err = await chain.transcribe(wav, "a.wav").catch((e) => e);
    expect(err.info.code).toBe("bad_request");
    expect(whisper).not.toHaveBeenCalled();
  });
});

// ---------- 16: media analysis fallback ----------
describe("analysis engine (frames + transcript, provider-neutral)", () => {
  const JPEG = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP////////////////////////////////////////////////////////////////////////////////////8AAAAAAAAAAAAAAAAAAAAAAAAAAAA=";
  const output = JSON.stringify({ schema_version: 2, classification: { is_advertisement: "yes", language: "ar", detected_product_type: null }, signals: [], ocr: [], rule_results: [], findings: [], claims_detected: [] });
  const req = {
    submission: { id: "s1", kind: "video", caption: "إعلان", text_content: null } as unknown as SubmissionData,
    ctx: buildContext({ submission: { kind: "video", caption: "إعلان", text_content: null } as never, promotion: null, product: null, orgSettings: null, packs: [], orgPacks: [] }),
    segments: [{ start: 0, end: 2, text: "إعلان مدفوع" }], rules: [], frames: [{ t: 0, url: JPEG }, { t: 1, url: JPEG }, { t: 2, url: JPEG }], duration: 3,
  };

  it("16. Gemini down → OpenAI receives the extracted frames as images plus the transcript text, not the raw video", async () => {
    const sent: unknown[] = [];
    const fetcher = async (_u: string, init?: RequestInit) => { sent.push(JSON.parse(String(init?.body))); return openaiOk(output); };
    const chain = new ProviderChain([gemini("gemini-3.6-flash", async () => { throw gErr(503, "UNAVAILABLE"); }), new OpenAIAdapter("sk-test-key-1234567890", "gpt-6.1-sol", { fetch: fetcher as never })], fresh());
    const engine = new ChainAnalysisEngine(chain);
    const ledger = new Ledger();
    const r = await engine.analyzeV2(req as never, ledger);
    expect(r).toMatchObject({ provider: "openai", fallback: true, batches: 1, batchesFailed: 0 });
    const content = (sent[0] as { input: { content: { type: string }[] }[] }).input.flatMap((m) => m.content);
    expect(content.filter((c) => c.type === "input_image")).toHaveLength(1); // three identical frames merged into one
    expect(JSON.stringify(content)).toContain("إعلان مدفوع");
    expect(ledger.attempts).toBe(2);
  });

  it("a batch whose answer stays invalid on every provider is marked failed (coverage partial), never filled in", async () => {
    const chain = new ProviderChain([gemini("gemini-3.6-flash", async () => ok("{}"))], fresh());
    const r = await new ChainAnalysisEngine(chain).analyzeV2(req as never);
    expect(r).toMatchObject({ output: null, batchesFailed: 1, failures: ["invalid_output"] });
  });

  it("packFrames keeps batches under the inline budget", () => {
    const f = (t: number, size: number): LoadedFrame => ({ t, until: t, size, media: { mime: "image/jpeg", data: "x" } });
    expect(packFrames([f(0, 6), f(1, 6), f(2, 6)], 12).map((b) => b.map((x) => x.t))).toEqual([[0, 1], [2]]);
  });

  it("SALEEM_TEST_PROVIDER=deterministic uses the test engine and never a real provider", () => {
    const e = analysisEngine((k) => ({ SALEEM_TEST_PROVIDER: "deterministic", SUPABASE_URL: "http://127.0.0.1:54421", GEMINI_API_KEY: "x" })[k]);
    expect(e?.name).not.toBe("chain");
  });
});

// ---------- 12, 14: metering ----------
describe("usage metering (ai_reserve / ai_settle)", () => {
  const env = (vals: Record<string, string> = {}) => (k: string) => vals[k];
  const rpc = (answer: unknown, error: unknown = null) => ({ rpc: vi.fn(async () => ({ data: answer, error })) });

  it("12. a duplicate request / resume of the same job reuses the reservation (reported, not counted twice)", async () => {
    const db = rpc({ ok: true, usage_id: 41, reused: true, remaining: 3 });
    const r = await reserve(db as never, env(), { capability: "analysis", user: "u", org: null, ref: "sub-1" });
    expect(r).toMatchObject({ ok: true, reservation: { usageId: 41, reused: true } });
    expect(db.rpc).toHaveBeenCalledWith("ai_reserve", expect.objectContaining({ _ref: "sub-1", _capability: "analysis" }));
  });

  it("14. usage limit reached → a typed refusal with the user-facing code", async () => {
    for (const reason of ["demo_quota", "quota_exceeded", "rate_limited"] as const) {
      const r = await reserve(rpc({ ok: false, reason, limit: 5 }) as never, env(), { capability: "ask", user: "u", org: null, ref: null });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.code).toBe(refusalCode(reason));
    }
  });

  it("fails closed when metering is unavailable, except on the isolated test stack (deterministic provider)", async () => {
    const broken = rpc(null, { message: "function ai_reserve does not exist" });
    expect((await reserve(broken as never, env(), { capability: "analysis", user: "u", org: null, ref: "s" })).ok).toBe(false);
    const testEnv = env({ SALEEM_TEST_PROVIDER: "deterministic", SUPABASE_URL: "http://127.0.0.1:54421" });
    expect((await reserve(broken as never, testEnv, { capability: "analysis", user: "u", org: null, ref: "s" })).ok).toBe(true);
  });

  it("settle: a job whose providers all failed is 'failed' (provider cost kept, allowance not charged); no provider work → 'released'", async () => {
    const db = rpc(null);
    const failedLedger = new Ledger();
    failedLedger.record({ provider: "gemini", model: "gemini-3.6-flash", ok: false, failure: "overloaded", duration_ms: 5 }, { input_tokens: 3, output_tokens: 0 });
    await settle(db as never, env(), { usageId: 7, reused: false, remaining: null, startedAt: Date.now() }, { status: "failed", ledger: failedLedger });
    expect(db.rpc).toHaveBeenLastCalledWith("ai_settle", expect.objectContaining({ _status: "failed", _attempts: 1 }));
    await settle(db as never, env(), { usageId: 8, reused: false, remaining: null, startedAt: Date.now() }, { status: "failed" });
    expect(db.rpc).toHaveBeenLastCalledWith("ai_settle", expect.objectContaining({ _status: "released" }));
  });
});

// ---------- 17, 18: evidence grounding, rule outcomes, citations, advisory ----------
describe("evidence grounding and rule outcomes", () => {
  const draft = (quote: string, extra: Partial<DraftFinding["evidence"]> = {}, type: DraftFinding["finding_type"] = "potential_risk"): DraftFinding => ({
    rule_code: "C1", finding_type: type, severity: "violation", confidence: 0.95, source: "llm",
    evidence: { modality: "caption", quote, t_start: null, t_end: null, page: null, ...extra },
    explanation_ar: "x", explanation_en: "x", missing_information_ar: null, suggested_fix_ar: "y", suggested_fix_en: "y",
  } as DraftFinding);
  const sources = { kind: "video" as const, duration: 20, frameTimes: [3],
    texts: [{ source: "caption", text: "خصم ٥٠٪ على كريم التبييض!", t_start: null, t_end: null }, { source: "transcript", text: "يعالج حب الشباب نهائياً", t_start: 5, t_end: 8 }] } as never;

  it("17. a fabricated quote is unverified; tolerant matching accepts diacritics, punctuation and prefixes", () => {
    expect(groundFinding(draft("يشفي من السكري"), sources)).toBe("unverified");
    expect(groundFinding(draft("كريمُ التبييضِ"), sources)).toBe("verified");
    expect(groundFinding(draft("يعالج حب الشباب", { t_start: 6, t_end: 7, modality: "audio" } as never), sources)).toBe("verified");
    expect(groundFinding(draft("يعالج حب الشباب", { t_start: 15, t_end: 16 }), sources)).toBe("unverified"); // wrong time
    expect(groundFinding(draft("", { modality: "visual", t_start: 3 } as never), sources)).toBe("model_visual");
    expect(groundFinding(draft("", { modality: "visual", t_start: 12 } as never), sources)).toBe("unverified"); // no such frame
    expect(quoteFound("والكريم", "الكريم الجديد ممتاز")).toBe(false); // two-letter fragments never match on their own
  });

  it("free-text explanations cannot add legal provisions the rule does not cite", () => {
    const r = scrubCitations("هذا مخالف للمادة 12 من نظام الإعلانات. أضف الإفصاح.", "المادة 4");
    expect(r.text).not.toMatch(/12/);
    expect(r.removed).toHaveLength(1);
    expect(scrubCitations("وفق المادة 4 يجب الإفصاح", "المادة 4").removed).toEqual([]);
  });

  it("C3 status: only active/advisory rules are evaluated; drafts, legal review and archived never apply", () => {
    expect(effectiveStatus({ review_state: "active", legal_status: "illustrative_pending_review" })).toBe("applied_illustrative");
    expect(effectiveStatus({ review_state: "active", legal_status: "legally_reviewed" })).toBe("applied");
    expect(effectiveStatus({ review_state: "active", pack: "sa-system" })).toBe("system");
    expect(effectiveStatus({ review_state: "advisory" })).toBe("advisory");
    expect(effectiveStatus({ review_state: "active", is_active: false })).toBe("inactive");
    for (const s of ["draft", "legal_review", "archived", null, "weird"]) expect(isEvaluated(effectiveStatus({ review_state: s }))).toBe(false);
  });

  // Engine fixtures (same shape as phase8-engine.test.ts).
  const mk = (code: string, extra: Partial<RuleRow> = {}): RuleRow => ({
    id: `id-${code}`, code, category: "commerce", pack: "sa-x", regulatory_source_id: "sa:X", source_status: "unknown", article_ref: "م1",
    title_ar: code, title_en: code, summary_ar: `فحص ${code}`, summary_en: null, check_kind: "llm", deterministic_check: null,
    finding_type_on_fail: "potential_risk", default_severity: "violation", applicability: {}, content_triggers: [], llm_instructions: "",
    review_state: "active", check_mode: "content", evidence_policy_ar: "x", applicability_ar: "عام", rule_version: "v", ...extra,
  });
  const sub: SubmissionData = {
    id: "s1", is_demo: false, kind: "text", caption: "", text_content: "خصم ٥٠٪ على كريم التبييض", platform: "x", product_category: "beauty",
    is_paid_ad: true, has_written_contract: true, ai_used: false, mawthooq_license_no: null, status: "analyzing", progress: 0, current_step: "llm",
  } as SubmissionData;
  const ctx = buildContext({
    submission: sub, promotion: null, product: null, orgSettings: null,
    packs: [{ code: "sa-x", default_sectors: [], enabled_by_default: true, always_enabled: true }], orgPacks: [],
  });
  const run = (rules: RuleRow[], m: Partial<ModelOutputV2>) =>
    evaluate({
      ctx, rules, texts: extractTexts(sub, [], []), legacy: { submission: sub, segments: [], onScreen: [], audioMode: null },
      model: { schema_version: 2, classification: { is_advertisement: "yes", language: "ar", detected_product_type: null }, signals: [], ocr: [], rule_results: [], findings: [], ...m } as ModelOutputV2,
      modelStatus: "ok", media: { transcriptionFailed: false, framesTotal: 0, framesAnalyzed: 0, batchesFailed: 0 },
    });
  const toModel = (f: DraftFinding) => ({ ...f, evidence: { modality: f.evidence.modality, quote: f.evidence.quote, t_start: null, t_end: null } }) as never;

  it("18. a rule the model omitted is «not evaluated», never «passed»; failed-without-finding needs a human", () => {
    const r = run([mk("C1"), mk("C2")], { rule_results: [{ rule_code: "C2", outcome: "failed", reason: "" }] as never });
    expect(r.ruleChecks.find((c) => c.rule_code === "C1")).toMatchObject({ outcome: "not_evaluated" });
    expect(r.ruleChecks.find((c) => c.rule_code === "C2")).toMatchObject({ outcome: "needs_human_review" });
  });

  it("an unverified quote is downgraded to a warning and sent to human review", () => {
    const r = run([mk("C1")], { findings: [toModel(draft("يشفي من السكري"))], rule_results: [{ rule_code: "C1", outcome: "failed", reason: "" }] as never });
    expect(r.findings[0]).toMatchObject({ severity: "warning", evidence_status: "unverified" });
    expect(r.ruleChecks[0]!.outcome).toBe("needs_human_review");
  });

  it("advisory rules are evaluated but their findings are labelled advisory and never violations", () => {
    const r = run([mk("A1", { review_state: "advisory" })], { findings: [toModel({ ...draft("كريم التبييض"), rule_code: "A1" })], rule_results: [{ rule_code: "A1", outcome: "failed", reason: "" }] as never });
    expect(r.findings[0]).toMatchObject({ severity: "warning", advisory: true, evidence_status: "verified" });
  });

  it("draft rules are never applied, even when the model reports a finding for them", () => {
    const r = run([mk("D1", { review_state: "draft" })], { findings: [toModel({ ...draft("كريم التبييض"), rule_code: "D1" })] });
    expect(r.findings.filter((f) => f.rule_code === "D1" && !f.rule_draft)).toHaveLength(0);
  });
});
