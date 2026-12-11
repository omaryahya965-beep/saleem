// Failover speed and safety, provider/model reporting, usage and cost recording (AI polish, 2026-11-29).
// Every provider is mocked: no request leaves the machine.
import { describe, expect, it, vi } from "vitest";
import type { GenerateContentResponse } from "@google/genai";
import { attemptTimeout, MIN_ATTEMPT_MS, ProviderChain, REQUEST_TIMEOUT_MS } from "../supabase/functions/_shared/providers/chain.ts";
import { CircuitBreaker, HARD_COOLDOWN_MS } from "../supabase/functions/_shared/providers/breaker.ts";
import { GeminiAdapter } from "../supabase/functions/_shared/providers/gemini.ts";
import { OpenAIAdapter, OpenAITranscriber, OPENAI_DEFAULT_MODEL, strictSchema } from "../supabase/functions/_shared/providers/openai.ts";
import { ChainAnalysisEngine } from "../supabase/functions/_shared/providers/analysis.ts";
import { Ledger } from "../supabase/functions/_shared/providers/ledger.ts";
import { ProviderError, type ContentPart, type GenerateRequest, type ProviderAdapter } from "../supabase/functions/_shared/providers/types.ts";
import { SchemaError } from "../supabase/functions/_shared/pipeline/schema.ts";
import { classifyProviderError } from "../supabase/functions/_shared/providers/errors.ts";
import { priceOf, textCost } from "../supabase/functions/_shared/pipeline/cost.ts";
import { reserve, settle } from "../supabase/functions/_shared/usage.ts";
import type { SubmissionData } from "../supabase/functions/_shared/types.ts";

const fresh = () => ({ sleep: vi.fn(async () => {}), breaker: new CircuitBreaker() });
const gOk = (text: string, finish = "STOP", tokens = { in: 1000, out: 200 }): GenerateContentResponse =>
  ({ candidates: [{ finishReason: finish, content: { parts: [{ text }] } }], usageMetadata: { promptTokenCount: tokens.in, candidatesTokenCount: tokens.out } }) as unknown as GenerateContentResponse;
const gErr = (status: number, message: string) => Object.assign(new Error(message), { status });
const gemini = (model: string, generate: (r: unknown) => Promise<GenerateContentResponse>) => new GeminiAdapter("test-key", model, { generate: generate as never });
const oJson = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const oOk = (text: string, usage = { input_tokens: 1000, output_tokens: 300 }) => oJson({ status: "completed", output_text: text, output: [], usage });
const openai = (fetcher: (url: string, init?: RequestInit) => Promise<Response>, model = "gpt-6.2-sol") =>
  new OpenAIAdapter("sk-test-key-1234567890", model, { fetch: fetcher as never });
const REQ: GenerateRequest<number> = {
  operation: "ask", system: "s", parts: [{ text: "q" }],
  schema: { type: "object", properties: { a: { type: "number" } }, required: ["a"] },
  parse: (raw) => {
    const a = (raw as { a?: unknown })?.a;
    if (typeof a !== "number") throw new SchemaError("a must be a number");
    return a;
  },
};

/** A scripted link that records the timeout it was given. */
function fakeLink(provider: "gemini" | "openai", model: string, script: (timeoutMs: number) => Promise<string>): ProviderAdapter & { timeouts: number[] } {
  const timeouts: number[] = [];
  return {
    provider, model, canGenerate: true, canTranscribe: false, timeouts,
    accepts: () => true, transcribes: () => false,
    generate: async (_req: GenerateRequest<unknown>, _parts: ContentPart[], timeoutMs: number) => {
      timeouts.push(timeoutMs);
      return { text: await script(timeoutMs), usage: { input_tokens: 10, output_tokens: 5 } };
    },
    transcribe: () => Promise.reject(new Error("no")),
  };
}
const down = (code: "overloaded" | "provider_down" | "rate_limited") => () =>
  Promise.reject(new ProviderError(code, true, undefined, { code, status: null, type: null, requestId: null, detail: code }));

describe("failover: permanent errors skip at once, transient ones move on without waiting", () => {
  it("invalid Gemini key (HTTP 401): every Gemini model is skipped, OpenAI answers, no backoff sleep", async () => {
    const fallbackModel = vi.fn(async () => gOk('{"a":0}'));
    const opts = fresh();
    const chain = new ProviderChain([
      gemini("gemini-3.6-flash", async () => { throw gErr(401, "UNAUTHENTICATED"); }),
      gemini("gemini-3.1-flash-lite", fallbackModel),
      openai(async () => oOk('{"a":1}')),
    ], opts);
    const r = await chain.generate(REQ);
    expect(r).toMatchObject({ data: 1, provider: "openai", model: "gpt-6.2-sol", fallback: true, attempts: 2 });
    expect(fallbackModel).not.toHaveBeenCalled();
    expect(opts.sleep).not.toHaveBeenCalled();
    expect(r.trace.map((t) => t.failure)).toEqual(["invalid_key", null]);
  });

  it("the invalid key opens the circuit for 10 minutes: the next request does not call Gemini at all", async () => {
    let t = 0;
    const breaker = new CircuitBreaker(() => t);
    const primary = vi.fn(async () => { throw gErr(400, "API key not valid. Please pass a valid API key. API_KEY_INVALID"); });
    const chain = new ProviderChain([gemini("gemini-3.6-flash", primary), openai(async () => oOk('{"a":2}'))], { breaker, sleep: async () => {} });
    await chain.generate(REQ);
    const second = await chain.generate(REQ);
    expect(primary).toHaveBeenCalledTimes(1);
    expect(second.trace.map((x) => x.failure)).toEqual(["circuit_open", null]);
    t = HARD_COOLDOWN_MS + 1;
    await chain.generate(REQ);
    expect(primary).toHaveBeenCalledTimes(2); // probed again after the cooldown
  });

  it("daily quota (429 RESOURCE_EXHAUSTED) on the primary and per-minute 429 on the fallback → OpenAI in the same pass", async () => {
    const opts = fresh();
    const chain = new ProviderChain([
      gemini("gemini-3.6-flash", async () => { throw gErr(429, "RESOURCE_EXHAUSTED: You exceeded your current quota, please check your plan and billing details"); }),
      gemini("gemini-3.1-flash-lite", async () => { throw gErr(429, "Quota exceeded for quota metric 'GenerateRequestsPerMinutePerProjectPerModel'"); }),
      openai(async () => oOk('{"a":3}')),
    ], opts);
    const r = await chain.generate(REQ);
    expect(r.trace.map((t) => t.failure)).toEqual(["insufficient_quota", "rate_limited", null]);
    expect(r.provider).toBe("openai");
    expect(opts.sleep).not.toHaveBeenCalled();
  });

  it("Gemini credit/billing refused as HTTP 400 FAILED_PRECONDITION on both models → OpenAI answers (not a stop)", async () => {
    const opts = fresh();
    const noCredit = async () => { throw gErr(400, "FAILED_PRECONDITION: Your prepayment credits are depleted. Please enable billing."); };
    const chain = new ProviderChain([gemini("gemini-3.6-flash", noCredit), gemini("gemini-3.1-flash-lite", noCredit), openai(async () => oOk('{"a":3}'))], opts);
    const r = await chain.generate(REQ);
    expect(r.trace.map((t) => t.failure)).toEqual(["insufficient_quota", "insufficient_quota", null]);
    expect(r.provider).toBe("openai");
  });

  it("OpenAI insufficient_quota (429) is classified as quota, not as a per-minute rate limit", () => {
    expect(classifyProviderError(429, JSON.stringify({ error: { type: "insufficient_quota", code: "insufficient_quota", message: "You exceeded your current quota" } })).code).toBe("insufficient_quota");
    expect(classifyProviderError(429, JSON.stringify({ error: { type: "requests", code: "rate_limit_exceeded", message: "Rate limit reached for requests per min" } })).code).toBe("rate_limited");
    expect(classifyProviderError(401, JSON.stringify({ error: { code: "invalid_api_key", message: "Incorrect API key provided: sk-abc123456789" } })).detail).not.toMatch(/sk-abc/);
    expect(classifyProviderError(404, JSON.stringify({ error: { code: "model_not_found", message: "The model does not exist" } })).code).toBe("model_not_found");
  });

  it("503 overload on both Gemini models → OpenAI, no backoff in the first pass", async () => {
    const opts = fresh();
    const chain = new ProviderChain([
      gemini("gemini-3.6-flash", async () => { throw gErr(503, "UNAVAILABLE: The model is overloaded"); }),
      gemini("gemini-3.1-flash-lite", async () => { throw gErr(503, "UNAVAILABLE"); }),
      openai(async () => oOk('{"a":4}')),
    ], opts);
    const r = await chain.generate(REQ);
    expect(r.trace.map((t) => t.failure)).toEqual(["overloaded", "overloaded", null]);
    expect(opts.sleep).not.toHaveBeenCalled();
  });

  it("model not found (404) skips only that model; the Gemini alternative still answers", async () => {
    const chain = new ProviderChain([
      gemini("gemini-3.6-flash", async () => { throw gErr(404, "models/gemini-3.6-flash is not found for API version v1beta"); }),
      gemini("gemini-3.1-flash-lite", async () => gOk('{"a":5}')),
    ], fresh());
    const r = await chain.generate(REQ);
    expect(r).toMatchObject({ data: 5, model: "gemini-3.1-flash-lite", fallback: true });
    expect(r.trace[0]!.failure).toBe("model_not_found");
  });
});

describe("failover speed: per-attempt timeouts leave time for the fallbacks", () => {
  it("attemptTimeout keeps 25 s per untried link, never below the floor, never above the ceiling", () => {
    expect(attemptTimeout(120_000, 2)).toBe(70_000);
    expect(attemptTimeout(120_000, 0)).toBe(REQUEST_TIMEOUT_MS);
    expect(attemptTimeout(45_000, 2)).toBe(MIN_ATTEMPT_MS);
    expect(attemptTimeout(10_000, 2)).toBe(10_000); // the deadline itself always wins
  });

  it("a primary that hangs is cut off early enough for the Gemini fallback and OpenAI to run within the deadline", async () => {
    vi.useFakeTimers();
    try {
      const hang = fakeLink("gemini", "gemini-3.6-flash", (ms) => new Promise((_, reject) => setTimeout(() => reject(new ProviderError("timeout", true, undefined, { code: "provider_down", status: null, type: null, requestId: null, detail: "t" })), ms)));
      const fb = fakeLink("gemini", "gemini-3.1-flash-lite", (ms) => new Promise((_, reject) => setTimeout(() => reject(new ProviderError("timeout", true, undefined, { code: "provider_down", status: null, type: null, requestId: null, detail: "t" })), ms)));
      const oa = fakeLink("openai", "gpt-6.2-sol", async () => '{"a":6}');
      const chain = new ProviderChain([hang, fb, oa], fresh());
      const start = Date.now();
      const p = chain.generate({ ...REQ, deadline: start + 120_000 });
      await vi.advanceTimersByTimeAsync(120_000);
      const r = await p;
      expect(r.provider).toBe("openai");
      expect(hang.timeouts[0]).toBe(70_000);
      expect(fb.timeouts[0]).toBeLessThanOrEqual(50_000);
      expect(oa.timeouts[0]).toBeGreaterThan(1_000);
      expect(Date.now() - start).toBeLessThanOrEqual(120_000);
    } finally {
      vi.useRealTimers();
    }
  });

  it("attempts are bounded: a provider that keeps failing is not hammered", async () => {
    const link = fakeLink("gemini", "gemini-3.6-flash", down("overloaded"));
    const chain = new ProviderChain([link], fresh());
    await expect(chain.generate({ ...REQ, rounds: 5, maxAttempts: 3 })).rejects.toBeInstanceOf(ProviderError);
    expect(link.timeouts.length).toBeLessThanOrEqual(3);
  });
});

describe("malformed output and truncation", () => {
  it("Gemini MAX_TOKENS truncation is not re-prompted on the same model (it would be cut again and billed again)", async () => {
    const cut = vi.fn(async () => gOk('{"a":', "MAX_TOKENS"));
    const chain = new ProviderChain([gemini("gemini-3.6-flash", cut), gemini("gemini-3.1-flash-lite", async () => gOk('{"a":7}'))], fresh());
    const r = await chain.generate(REQ);
    expect(cut).toHaveBeenCalledOnce();
    expect(r).toMatchObject({ data: 7, fallback: true });
  });

  it("OpenAI incomplete (max_output_tokens) is not re-prompted either; the failure is typed when nothing is left", async () => {
    const fetcher = vi.fn(async () => oJson({ status: "incomplete", incomplete_details: { reason: "max_output_tokens" }, output: [], usage: { input_tokens: 50, output_tokens: 12000 } }));
    const chain = new ProviderChain([openai(fetcher)], fresh());
    const ledger = new Ledger();
    await expect(chain.generate(REQ, ledger)).rejects.toBeInstanceOf(SchemaError);
    expect(fetcher).toHaveBeenCalledOnce();
    expect(ledger.tokens().output).toBe(12000); // the cut-off answer was still billed and is recorded
  });

  it("a schema-invalid answer on every link fails as a schema error (no fabricated value), each attempt recorded", async () => {
    const chain = new ProviderChain([gemini("gemini-3.6-flash", async () => gOk('{"b":1}')), openai(async () => oOk('{"b":1}'))], fresh());
    const ledger = new Ledger();
    await expect(chain.generate(REQ, ledger)).rejects.toBeInstanceOf(SchemaError);
    expect(ledger.trace.map((t) => `${t.provider}:${t.failure}`)).toEqual(["gemini:schema", "gemini:schema", "openai:schema", "openai:schema"]);
  });
});

describe("both providers unavailable", () => {
  it("Gemini overloaded and OpenAI 500: typed error after bounded attempts, ledger has every attempt, nothing answered", async () => {
    const chain = new ProviderChain([
      gemini("gemini-3.6-flash", async () => { throw gErr(503, "UNAVAILABLE"); }),
      gemini("gemini-3.1-flash-lite", async () => { throw gErr(503, "UNAVAILABLE"); }),
      openai(async () => oJson({ error: { message: "server error" } }, 500)),
    ], fresh());
    const ledger = new Ledger();
    const err = await chain.generate({ ...REQ, rounds: 2 }, ledger).catch((e) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect(["overloaded", "provider_down"]).toContain(err.info.code);
    expect(ledger.attempts).toBe(6);
    expect(ledger.answered).toBeNull();
  });

  it("no provider configured at all: a typed missing_key error, no request", async () => {
    const chain = new ProviderChain([], fresh());
    await expect(chain.generate(REQ)).rejects.toMatchObject({ info: { code: "missing_key" } });
  });
});

describe("safety refusals are final", () => {
  it("Gemini SAFETY finish: OpenAI is never asked", async () => {
    const fetcher = vi.fn(async () => oOk('{"a":1}'));
    const chain = new ProviderChain([gemini("gemini-3.6-flash", async () => gOk("", "SAFETY")), openai(fetcher)], fresh());
    await expect(chain.generate(REQ)).rejects.toMatchObject({ info: { code: "safety_blocked" } });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("Gemini prompt blocked (promptFeedback.blockReason): final", async () => {
    const blocked = { promptFeedback: { blockReason: "PROHIBITED_CONTENT" }, candidates: [] } as unknown as GenerateContentResponse;
    const other = vi.fn(async () => gOk('{"a":1}'));
    const chain = new ProviderChain([gemini("gemini-3.6-flash", async () => blocked), gemini("gemini-3.1-flash-lite", other)], fresh());
    await expect(chain.generate(REQ)).rejects.toMatchObject({ info: { code: "safety_blocked" } });
    expect(other).not.toHaveBeenCalled();
  });

  it("OpenAI refusal content, content_filter and HTTP 400 content policy are all safety_blocked and stop the chain", async () => {
    const cases = [
      oJson({ status: "completed", output: [{ type: "message", content: [{ type: "refusal", refusal: "I can't help with that." }] }], usage: { input_tokens: 5, output_tokens: 5 } }),
      oJson({ status: "incomplete", incomplete_details: { reason: "content_filter" }, output: [], usage: { input_tokens: 5, output_tokens: 0 } }),
      oJson({ error: { type: "invalid_request_error", code: "content_policy_violation", message: "Your request was rejected by our safety system" } }, 400),
    ];
    for (const res of cases) {
      const after = vi.fn(async () => gOk('{"a":1}'));
      const chain = new ProviderChain([openai(async () => res.clone()), gemini("gemini-3.6-flash", after)], fresh());
      await expect(chain.generate(REQ)).rejects.toMatchObject({ info: { code: "safety_blocked" } });
      expect(after).not.toHaveBeenCalled();
    }
  });

  it("in an analysis, a refused batch is marked failed (coverage partial), never re-sent to OpenAI", async () => {
    const fetcher = vi.fn(async () => oOk("{}"));
    const chain = new ProviderChain([gemini("gemini-3.6-flash", async () => gOk("", "SAFETY")), openai(fetcher)], fresh());
    const engine = new ChainAnalysisEngine(chain);
    const sub = { id: "s", kind: "text", caption: "x", text_content: "y" } as SubmissionData;
    const r = await engine.analyzeV2({ submission: sub, ctx: { channels: [], audience: [], enabledPacks: [] } as never, segments: [], rules: [], frames: [], duration: null });
    expect(r).toMatchObject({ output: null, batchesFailed: 1, failures: ["safety_blocked"] });
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe("provider/model reporting, usage and cost recording", () => {
  it("the answering provider and model are reported (never the primary's), with the fallback flag and the full trace", async () => {
    const chain = new ProviderChain([
      gemini("gemini-3.6-flash", async () => { throw gErr(503, "UNAVAILABLE"); }),
      gemini("gemini-3.1-flash-lite", async () => gOk("not json", "STOP", { in: 800, out: 100 })),
      openai(async () => oOk('{"a":9}', { input_tokens: 1200, output_tokens: 300 })),
    ], fresh());
    const ledger = new Ledger();
    const r = await chain.generate(REQ, ledger);
    expect(r).toMatchObject({ provider: "openai", model: "gpt-6.2-sol", fallback: true, attempts: 4 });
    expect(ledger.answered).toEqual({ provider: "openai", model: "gpt-6.2-sol" });
    // Failed attempts that returned usage (the two schema-invalid Flash-Lite answers) are billed and recorded too.
    expect(ledger.tokens()).toMatchObject({ input: 800 * 2 + 1200, output: 100 * 2 + 300 });
    const expected = (2 * 800 * 0.25 + 2 * 100 * 1.5 + 1200 * 2 + 300 * 10) / 1e6;
    expect(ledger.cost(() => undefined, new Date("2026-12-01"))).toBeCloseTo(expected, 9);
  });

  it("an unpriced model makes the job cost null (never $0); a PRICE_ override makes it known", () => {
    const ledger = new Ledger();
    ledger.record({ provider: "gemini", model: "gemini-3.7-flash", ok: true, failure: null, duration_ms: 1 }, { input_tokens: 1000, output_tokens: 100 });
    expect(ledger.cost(() => undefined)).toBeNull();
    expect(ledger.cost((k) => (k === "PRICE_GEMINI_3_7_FLASH" ? "1,0.1,4" : undefined))).toBeCloseTo((1000 * 1 + 100 * 4) / 1e6, 9);
  });

  it("Whisper is billed per audio minute; Gemini transcription tokens use the audio input price (Flash-Lite)", () => {
    const ledger = new Ledger();
    ledger.addAudioSeconds("whisper-1", 30);
    ledger.record({ provider: "gemini", model: "gemini-3.1-flash-lite", ok: true, failure: null, duration_ms: 1 }, { input_tokens: 1000, output_tokens: 0 }, { audio: true });
    expect(ledger.cost(() => undefined)).toBeCloseTo(0.003 + 1000 * 0.5 / 1e6, 9);
  });

  it("current prices (checked 2026-11-29) and the dated Flash increase", () => {
    expect(priceOf("gpt-6.2-sol")).toMatchObject({ input: 2, cached: 0.1, output: 10 });
    expect(priceOf("gemini-3.5-flash-lite")).toMatchObject({ input: 0.3, output: 2.5 });
    expect(priceOf("gemini-3.6-flash", undefined, new Date("2027-01-01T00:00:00Z"))).toMatchObject({ input: 1.5, output: 7.5 });
    expect(priceOf("gemini-3.6-flash", "0.1,0.01,0.2", new Date("2027-06-01"))).toMatchObject({ input: 0.1 });
    expect(priceOf("gemini-3.5-flash")).toBeNull();
    expect(textCost("gemini-2.5-flash", { input_tokens: 1e6, output_tokens: 0 }, undefined, new Date(), { audio: true })).toBeCloseTo(1.0, 9);
  });

  it("a fallback does not consume a second allowance: one reservation, one settlement with every attempt and its cost", async () => {
    const calls: { fn: string; args: Record<string, unknown> }[] = [];
    const db = { rpc: async (fn: string, args?: Record<string, unknown>) => {
      calls.push({ fn, args: args ?? {} });
      return { data: fn === "ai_reserve" ? { ok: true, usage_id: 42, reused: false, remaining: 9 } : null, error: null };
    } };
    const env = () => undefined;
    const reserved = await reserve(db, env, { capability: "analysis", user: "u", org: null, ref: "sub-1" });
    if (!reserved.ok) throw new Error("refused");
    const chain = new ProviderChain([
      gemini("gemini-3.6-flash", async () => { throw gErr(503, "UNAVAILABLE"); }),
      openai(async () => oOk('{"a":1}', { input_tokens: 1000, output_tokens: 100 })),
    ], fresh());
    const ledger = new Ledger();
    await chain.generate(REQ, ledger);
    await settle(db, env, reserved.reservation, { status: "succeeded", ledger });
    expect(calls.map((c) => c.fn)).toEqual(["ai_reserve", "ai_settle"]);
    expect(calls[1]!.args).toMatchObject({
      _usage_id: 42, _status: "succeeded", _provider: "openai", _model: "gpt-6.2-sol", _attempts: 2, _fallback: true,
      _tokens: { input: 1000, output: 100, cached: 0, thinking: 0 },
    });
    expect(calls[1]!.args._cost_usd).toBeCloseTo((1000 * 2 + 100 * 10) / 1e6, 9);
    expect((calls[1]!.args._trace as { failure: string | null }[]).map((t) => t.failure)).toEqual(["overloaded", null]);
  });

  it("a job whose providers all failed settles as failed with null cost when a tried model is unpriced", async () => {
    const calls: Record<string, unknown>[] = [];
    const db = { rpc: async (_fn: string, args?: Record<string, unknown>) => { calls.push(args ?? {}); return { data: null, error: null }; } };
    const ledger = new Ledger();
    ledger.record({ provider: "gemini", model: "gemini-3.7-flash", ok: false, failure: "schema", duration_ms: 5 }, { input_tokens: 100, output_tokens: 10 });
    await settle(db, () => undefined, { usageId: 7, reused: false, remaining: null, startedAt: Date.now() }, { status: "failed", ledger });
    expect(calls[0]).toMatchObject({ _status: "failed", _cost_usd: null, _attempts: 1, _failure: "schema" });
  });
});

describe("OpenAI request formats (verified against the docs, 2026-11-29)", () => {
  it("default model is gpt-6.2-sol; images go as input_image data URLs with detail high; strict json_schema", async () => {
    expect(OPENAI_DEFAULT_MODEL).toBe("gpt-6.2-sol");
    let body: Record<string, unknown> = {};
    const adapter = openai(async (_u, init) => { body = JSON.parse(String(init?.body)); return oOk('{"a":1}'); });
    await adapter.generate(REQ as GenerateRequest<unknown>, [{ text: "t" }, { media: { mime: "image/jpeg", data: "AAAA" } }], 10_000);
    const content = (body.input as { content: Record<string, unknown>[] }[])[0]!.content;
    expect(content[1]).toEqual({ type: "input_image", image_url: "data:image/jpeg;base64,AAAA", detail: "high" });
    expect(body).toMatchObject({ store: false, text: { format: { type: "json_schema", strict: true } } });
  });

  it("OpenAI never receives inline audio or video: such a request is unsupported for that link", () => {
    const adapter = openai(async () => oOk("{}"));
    expect(adapter.accepts("audio/wav")).toBe(false);
    expect(adapter.accepts("video/mp4")).toBe(false);
    expect(adapter.accepts("image/webp")).toBe(true);
  });

  it("strict schema: an optional enum property also accepts null", () => {
    const s = strictSchema({ type: "object", properties: { lvl: { type: "string", enum: ["a", "b"] } }, required: [] }) as { properties: { lvl: { type: unknown; enum: unknown[] } } };
    expect(s.properties.lvl.type).toEqual(["string", "null"]);
    expect(s.properties.lvl.enum).toEqual(["a", "b", null]);
  });

  it("transcription: whisper-1 with verbose_json segments; gpt-transcribe (no timestamps) is never used for timed evidence", () => {
    expect(new OpenAITranscriber("sk-test-key-1234567890", "whisper-1").transcribes("audio/wav")).toBe(true);
    expect(new OpenAITranscriber("sk-test-key-1234567890", "gpt-transcribe").transcribes("audio/wav")).toBe(false);
  });
});
