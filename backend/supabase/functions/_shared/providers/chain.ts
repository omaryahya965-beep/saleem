// Provider chain (D233): Gemini primary model → Gemini fallback model → OpenAI → typed failure. Every AI operation goes
// through it, so failover, bounded attempts, the deadline, the circuit breaker and usage accounting behave the same
// everywhere. What each failure does is decided by failoverAction (errors.ts):
//   stop (bad input, safety refusal)      → thrown at once; a safety refusal is never retried on another provider
//   skip_provider (missing/invalid key)   → that provider's other models are skipped too
//   skip_model (quota, model, capability) → the next link, this one not again in this call
//   transient (429/5xx/overload/timeout)  → the next link at once; another round after a backoff (ROUND_DELAYS_MS)
// A schema-invalid answer gets one corrective re-prompt on the same model, then the next link.
import { SchemaError, parseModelJson } from "../pipeline/schema.ts";
import type { TokenUsage } from "../types.ts";
import { CircuitBreaker, sharedBreaker } from "./breaker.ts";
import { classifyProviderError, failoverAction, type ProviderErrorCode } from "./errors.ts";
import { Ledger } from "./ledger.ts";
import {
  ProviderError, type ContentPart, type GenerateRequest, type GenerateResult, type ProviderAdapter, type TranscriptionResult,
} from "./types.ts";

/** Waits before the 2nd, 3rd and 4th round (jitter added). The first pass over the chain never waits. */
export const ROUND_DELAYS_MS = [3_000, 8_000, 15_000] as const;
export const DEFAULT_MAX_ATTEMPTS = 6;
export const DEFAULT_DEADLINE_MS = 120_000;
/** Per-request ceiling; the remaining deadline lowers it. */
export const REQUEST_TIMEOUT_MS = 90_000;
/**
 * Time kept back for each later link of the chain that has not been tried yet, so a primary that hangs cannot eat
 * the whole deadline and leave the fallbacks nothing (a hung Gemini call used to take 90 s of a 120 s analysis).
 */
export const FALLBACK_RESERVE_MS = 25_000;
/** No attempt gets less than this (or the remaining deadline, if shorter): a real answer needs time. */
export const MIN_ATTEMPT_MS = 30_000;

/**
 * Ceiling of one transcription attempt while another link can still answer. Clips are at most 90 s and real answers took
 * 3–11 s (2026-11-29); a request that hung used to hold the whole analysis for 60–94 s before the next link was asked.
 * The last usable link keeps REQUEST_TIMEOUT_MS.
 */
export const TRANSCRIBE_ATTEMPT_MS = 45_000;

/**
 * Ceiling of the first attempt on a fallback model while a whole second one still fits. Measured with the real Gemini
 * 3.1 Flash-Lite (2026-12-25): 79 of 82 answers took 1–13 s, the others 19, 38 and 61 s, and 8 requests never answered and
 * held the check until the limit; asked again, they were answered in 2–10 s.
 */
export const FALLBACK_ATTEMPT_MS = 45_000;

/** Timeout of one attempt: the request ceiling, minus what the untried later links need, never below the floor. */
export function attemptTimeout(remaining: number, laterLinks: number, ceiling = REQUEST_TIMEOUT_MS): number {
  return Math.min(laterLinks > 0 ? ceiling : REQUEST_TIMEOUT_MS, remaining, Math.max(MIN_ATTEMPT_MS, remaining - laterLinks * FALLBACK_RESERVE_MS));
}

export interface ChainOptions {
  breaker?: CircuitBreaker;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

export const linkKey = (l: Pick<ProviderAdapter, "provider" | "model">) => `${l.provider}:${l.model}`;

export function providerError(code: ProviderErrorCode, message: string): ProviderError {
  const retryable = failoverAction(code) === "transient";
  return new ProviderError(message, retryable, undefined, { code, status: null, type: code, requestId: null, detail: message });
}

/** Anything thrown by an adapter that is not already classified is treated as a network/outage failure. */
function asProviderError(e: unknown): ProviderError {
  if (e instanceof ProviderError) return e;
  const info = classifyProviderError(null, "");
  return new ProviderError("AI provider request failed", true, undefined, info);
}

/** A transcription the caller's `verify` refused: recorded and billed, then the next link is asked. */
class Refused extends Error {
  constructor(readonly reason: string, readonly usage: TokenUsage) {
    super("transcription refused by verification");
  }
}

/** A non-schema error thrown by the caller's `parse`: rethrown as is, never failed over. */
class Rejected extends Error {
  constructor(readonly original: unknown, readonly usage: TokenUsage) {
    super("rejected by validation");
  }
}

const correction = (e: SchemaError): ContentPart => ({
  text: `The previous response failed validation: ${e.message}. Return corrected JSON. Do not invent evidence or missing information to satisfy validation; omit unsupported findings instead.`,
});

interface RunOptions<R> {
  /** The links that can serve this kind of operation (generation or transcription), in chain order. */
  links: ProviderAdapter[];
  deadline: number;
  maxAttempts: number;
  rounds: number;
  schemaRetries: number;
  eligible: (link: ProviderAdapter) => boolean;
  attempt: (link: ProviderAdapter, retry: SchemaError | null, timeoutMs: number) => Promise<{ value: R; usage: TokenUsage }>;
  audio?: boolean;
  /** Attempt ceiling while later links remain (default REQUEST_TIMEOUT_MS). */
  ceiling?: number;
}

export class ProviderChain {
  private readonly breaker: CircuitBreaker;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;
  constructor(readonly links: ProviderAdapter[], opts: ChainOptions = {}) {
    this.breaker = opts.breaker ?? sharedBreaker;
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.now = opts.now ?? Date.now;
  }

  get primary(): ProviderAdapter | undefined {
    return this.links[0];
  }

  /** Structured (schema) or free-text generation. Records every attempt in `ledger`. */
  async generate<T>(req: GenerateRequest<T>, ledger = new Ledger()): Promise<GenerateResult<T>> {
    const mimes = req.parts.flatMap((p) => ("media" in p ? [p.media.mime] : []));
    const start = ledger.attempts;
    const traceStart = ledger.trace.length;
    let raw: unknown = null;
    const out = await this.run<T>(ledger, {
      links: this.links.filter((l) => l.canGenerate),
      deadline: req.deadline ?? this.now() + DEFAULT_DEADLINE_MS,
      maxAttempts: req.maxAttempts ?? DEFAULT_MAX_ATTEMPTS,
      rounds: req.rounds ?? 2,
      schemaRetries: req.schemaRetries ?? 1,
      eligible: (link) => mimes.every((m) => link.accepts(m)),
      attempt: async (link, retry, timeoutMs) => {
        const parts = retry ? [...req.parts, correction(retry)] : req.parts;
        const answer = await link.generate(req as GenerateRequest<unknown>, parts, timeoutMs);
        try {
          raw = req.schema ? parseModelJson(answer.text) : answer.text;
          return { value: req.parse(raw), usage: answer.usage };
        } catch (e) {
          if (e instanceof SchemaError) {
            e.usage = answer.usage;
            throw e;
          }
          // The caller's own validation refused the content (e.g. an invented licence): final, not a provider fault.
          throw new Rejected(e, answer.usage);
        }
      },
    });
    return {
      data: out.value, raw, provider: out.link.provider, model: out.link.model, usage: out.usage,
      attempts: ledger.attempts - start, fallback: out.fallback, trace: ledger.trace.slice(traceStart),
    };
  }

  /**
   * Speech to timed segments. Gemini reads WAV or the original container; OpenAI uses its transcription endpoint.
   * `verify` (VIDEO bug, 2026-11-29): an answer it refuses (empty or unreliable while speech may be present) is not
   * believed. It is recorded (it was billed), that link is not asked again, and the next link of the chain is asked:
   * Gemini primary → Gemini alternative → OpenAI Whisper, each at most once for this reason. When no link gives an
   * accepted answer, the latest refused answer comes back with every refused answer in `refused` (never a fabricated
   * transcript), and the caller decides (agreement between independent models, or human review).
   */
  async transcribe(
    audio: Blob, fileName: string, ledger = new Ledger(),
    opts: { deadline?: number; maxAttempts?: number; verify?: (r: TranscriptionResult) => string | null } = {},
  ): Promise<TranscriptionResult> {
    const mime = audio.type.split(";")[0]!.toLowerCase();
    const traceStart = ledger.trace.length;
    const start = ledger.attempts;
    const refused: TranscriptionResult[] = [];
    const finish = (r: TranscriptionResult, fallback: boolean): TranscriptionResult => ({
      ...r, attempts: ledger.attempts - start, fallback, trace: ledger.trace.slice(traceStart),
      ...(refused.length ? { refused: refused.map(({ refused: _r, trace: _t, ...x }) => x) } : {}),
    });
    let out: { value: TranscriptionResult; fallback: boolean };
    try {
      out = await this.run<TranscriptionResult>(ledger, {
        links: this.links.filter((l) => l.canTranscribe),
        // Transcription keeps its own budget (two full requests), separate from the analysis deadline.
        deadline: opts.deadline ?? this.now() + 2 * REQUEST_TIMEOUT_MS + 2_000,
        maxAttempts: opts.maxAttempts ?? DEFAULT_MAX_ATTEMPTS,
        rounds: 3,
        schemaRetries: 1,
        audio: true,
        ceiling: TRANSCRIBE_ATTEMPT_MS,
        eligible: (link) => link.transcribes(mime),
        attempt: async (link, _retry, timeoutMs) => {
          const r = await link.transcribe(audio, fileName, timeoutMs);
          if (r.usage === undefined && r.seconds) ledger.addAudioSeconds(r.model, r.seconds);
          const usage = r.usage ?? { input_tokens: 0, output_tokens: 0 };
          const why = opts.verify?.(r) ?? null;
          if (why) {
            refused.push({ ...r, refused_reason: why });
            throw new Refused(why, usage);
          }
          return { value: r, usage };
        },
      });
    } catch (e) {
      // No link gave a believable answer: the latest refused one is the caller's evidence, flagged, never a transcript.
      if (refused.length) return finish(refused.at(-1)!, refused.length > 1);
      throw e;
    }
    return finish(out.value, out.fallback);
  }

  private async run<R>(ledger: Ledger, o: RunOptions<R>): Promise<{ value: R; usage: TokenUsage; link: ProviderAdapter; fallback: boolean }> {
    const excluded = new Set<string>();
    const skippedProviders = new Set<string>();
    let attempts = 0;
    let lastSchema: SchemaError | null = null;
    let lastProvider: ProviderError | null = null;
    let lastTransient: ProviderError | null = null;
    let blockedCode: string | null = null;
    let unsupported = false;
    const usable = () => o.links.some((l) => !excluded.has(linkKey(l)) && !skippedProviders.has(l.provider));

    for (let round = 0; round < o.rounds && usable(); round++) {
      if (round > 0) {
        const delay = ROUND_DELAYS_MS[Math.min(round - 1, ROUND_DELAYS_MS.length - 1)]! + Math.random() * 500;
        if (this.now() + delay + 5_000 >= o.deadline) break;
        await this.sleep(delay);
      }
      for (const [index, link] of o.links.entries()) {
        const key = linkKey(link);
        if (excluded.has(key) || skippedProviders.has(link.provider)) continue;
        if (!o.eligible(link)) {
          excluded.add(key);
          unsupported = true;
          ledger.skip({ provider: link.provider, model: link.model, ok: false, failure: "unsupported_capability", duration_ms: 0 });
          continue;
        }
        const blocked = this.breaker.blocked(key);
        if (blocked) {
          blockedCode = blocked;
          ledger.skip({ provider: link.provider, model: link.model, ok: false, failure: "circuit_open", duration_ms: 0 });
          continue;
        }
        let retry: SchemaError | null = null;
        let schemaLeft = o.schemaRetries;
        while (true) {
          const remaining = o.deadline - this.now();
          if (attempts >= o.maxAttempts || remaining <= 1_000) return this.fail(lastSchema, lastTransient ?? lastProvider, blockedCode, unsupported, true);
          attempts++;
          const t0 = this.now();
          // Later links still usable in this pass (a later round has the whole remaining deadline to itself).
          const later = round === 0
            ? o.links.slice(index + 1).filter((l) => !excluded.has(linkKey(l)) && !skippedProviders.has(l.provider) && o.eligible(l) && !this.breaker.blocked(linkKey(l))).length
            : 0;
          // Measured for Gemini's fallback model only, and useless without a second round.
          const patience = index > 0 && link.provider === "gemini" && o.rounds > 1 && round === 0 && remaining >= 2 * FALLBACK_ATTEMPT_MS ? FALLBACK_ATTEMPT_MS : REQUEST_TIMEOUT_MS;
          try {
            const r = await o.attempt(link, retry, Math.min(patience, attemptTimeout(remaining, later, o.ceiling)));
            this.breaker.success(key);
            ledger.record({ provider: link.provider, model: link.model, ok: true, failure: null, duration_ms: this.now() - t0 }, r.usage, { audio: o.audio });
            const fallback = index > 0;
            if (fallback) {
              ledger.markFallback();
              console.warn(JSON.stringify({ event: "ai_fallback_used", provider: link.provider, model: link.model, attempts }));
            }
            return { ...r, link, fallback };
          } catch (e) {
            if (e instanceof Refused) {
              // Answered and billed, but not believable (empty/unreliable while speech may be present): next link.
              ledger.record({ provider: link.provider, model: link.model, ok: false, failure: e.reason, duration_ms: this.now() - t0 }, e.usage, { audio: o.audio });
              excluded.add(key);
              break;
            }
            if (e instanceof Rejected) {
              ledger.record({ provider: link.provider, model: link.model, ok: false, failure: "rejected", duration_ms: this.now() - t0 }, e.usage, { audio: o.audio });
              throw e.original;
            }
            if (e instanceof SchemaError) {
              ledger.record({ provider: link.provider, model: link.model, ok: false, failure: "schema", duration_ms: this.now() - t0 }, e.usage, { audio: o.audio });
              lastSchema = e;
              // A cut-off answer is not re-prompted on the same model (it would be cut off again, and billed again).
              if (!e.truncated && schemaLeft-- > 0) { retry = e; continue; }
              excluded.add(key);
              break;
            }
            const err = asProviderError(e);
            const code = err.info?.code ?? "unknown";
            const action = failoverAction(code);
            this.breaker.failure(key, action, code);
            ledger.record({ provider: link.provider, model: link.model, ok: false, failure: code, duration_ms: this.now() - t0 });
            console.warn(JSON.stringify({ event: "ai_attempt_failed", provider: link.provider, model: link.model, code, action }));
            if (action === "stop") throw err;
            if (action === "skip_provider") skippedProviders.add(link.provider);
            if (action === "skip_model") excluded.add(key);
            if (action === "transient") lastTransient = err;
            lastProvider = err;
            break;
          }
        }
      }
    }
    return this.fail(lastSchema, lastTransient ?? lastProvider, blockedCode, unsupported, false);
  }

  /** Graceful typed failure: never a fake result. */
  private fail(schema: SchemaError | null, provider: ProviderError | null, blocked: string | null, unsupported: boolean, budget: boolean): never {
    // Only schema failures: the caller decides (analysis marks the batch failed, coverage partial).
    if (schema && !provider) throw schema;
    if (provider) throw provider;
    if (blocked) throw providerError(blocked as ProviderErrorCode, `every AI provider is cooling down after repeated failures (${blocked})`);
    if (unsupported) throw providerError("unsupported_capability", "no configured AI provider supports this input");
    if (budget) throw providerError("provider_down", "the AI request deadline or attempt budget was exhausted");
    throw providerError("missing_key", "no AI provider is configured");
  }
}
