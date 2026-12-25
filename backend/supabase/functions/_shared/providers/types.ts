// Shared provider contracts (D233): one request and one response shape for every AI operation, whichever provider
// (Gemini or OpenAI) answers. Adapters translate these to their API; the chain (chain.ts) picks the provider.
import type { AnalysisContext, RuleRow, SubmissionData, TokenUsage, TranscriptSegment } from "../types.ts";
import type { ModelOutputV2 } from "../pipeline/schema-v2.ts";
import type { ProviderErrorInfo } from "./errors.ts";
import type { ScoredSegment } from "../rules/speech.ts";
import type { Ledger } from "./ledger.ts";

export type ProviderName = "gemini" | "openai";
export type ThinkingLevel = "LOW" | "MEDIUM" | "HIGH";
/** The user-visible operation a request belongs to (logs, traces, per-operation limits). */
export type Operation = "analysis" | "transcription" | "rule_test" | "ask" | "correction" | "script" | "rule_draft";

/** Inline content: text, or base64 media (images for every provider; audio/video only where supported). */
export type ContentPart = { text: string } | { media: { mime: string; data: string } };

export interface GenerateRequest<T> {
  operation: Operation;
  system: string;
  parts: ContentPart[];
  /** JSON schema for structured output. Absent: free text, `parse` receives the text. */
  schema?: Record<string, unknown>;
  /** Validates the parsed answer. A SchemaError is retried once on the same model, then on the next provider. */
  parse: (raw: unknown) => T;
  maxOutputTokens?: number;
  temperature?: number;
  thinking?: ThinkingLevel;
  /** Absolute epoch ms after which no new attempt starts and running ones are aborted. */
  deadline?: number;
  /** Upper bound on provider requests for this call (all providers together). */
  maxAttempts?: number;
  /** Passes over the chain; later passes retry transient failures after a backoff. Default 2. */
  rounds?: number;
  /** Corrective re-prompts per model after a schema-invalid answer. Default 1. */
  schemaRetries?: number;
}

export interface TraceEntry {
  provider: ProviderName;
  model: string;
  ok: boolean;
  /** Error class (ProviderErrorCode, "schema", or "circuit_open") of a failed attempt; null on success. */
  failure: string | null;
  duration_ms: number;
}

export interface GenerateResult<T> {
  data: T;
  /** The model's parsed JSON (or text) before validation, kept for audit. */
  raw: unknown;
  provider: ProviderName;
  model: string;
  /** Tokens of every attempt of this call, including failed ones (provider-side consumption). */
  usage: TokenUsage;
  attempts: number;
  /** True when a link other than the first in the chain answered. */
  fallback: boolean;
  trace: TraceEntry[];
}

/** One raw provider answer, before JSON parsing and validation. */
export interface AdapterAnswer {
  text: string;
  usage: TokenUsage;
}

export interface TranscriptionResult {
  full_text: string;
  segments: TranscriptSegment[];
  /** Same segments with confidence signals (no_speech_prob, avg_logprob, compression_ratio, uncertain). */
  scored: ScoredSegment[];
  provider: string;
  model: string;
  /** Audio seconds (per-minute billing for OpenAI Whisper). */
  seconds: number;
  /** Token-billed providers (Gemini); absent for per-minute ASR such as Whisper. */
  usage?: TokenUsage;
  /** The provider flagged unclear speech (Gemini), or segment confidence is low (Whisper). */
  requires_human_review: boolean;
  attempts?: number;
  fallback?: boolean;
  trace?: TraceEntry[];
  /** Why the caller's verification refused this answer (it is then evidence, not a transcript). */
  refused_reason?: string;
  /** Every answer verification refused in this call, in the order they came (VIDEO bug: empty/unreliable answers). */
  refused?: Omit<TranscriptionResult, "refused" | "trace">[];
}

export interface TranscribeOptions {
  /** Returns a reason to refuse an answer (it is recorded and the next link is asked), or null to accept it. */
  verify?: (r: TranscriptionResult) => string | null;
}

/** One (provider, model) pair of the chain. */
export interface ProviderAdapter {
  readonly provider: ProviderName;
  readonly model: string;
  /** False for transcription-only models (OpenAI Whisper): the chain never sends them generation requests. */
  readonly canGenerate: boolean;
  /** False for chat-only models (OpenAI generation link); Whisper and Gemini transcribe. */
  readonly canTranscribe: boolean;
  /** Media types this model accepts inline in generate(); anything else is an unsupported capability. */
  accepts(mime: string): boolean;
  /** Audio/video containers this model can transcribe. */
  transcribes(mime: string): boolean;
  /** One request, no retry. Throws ProviderError (classified) on failure. */
  generate(req: GenerateRequest<unknown>, parts: ContentPart[], timeoutMs: number): Promise<AdapterAnswer>;
  /** One transcription request, no retry. Throws ProviderError, or SchemaError for an invalid transcript. */
  transcribe(audio: Blob, fileName: string, timeoutMs: number): Promise<TranscriptionResult>;
}

export interface FrameInput {
  t: number;
  /** HTTPS (signed) URL or data: URL of a JPEG ≤ 768 px. */
  url: string;
}

/** v2 request: context + only the applicable rules (the engine sends the model-evaluated ones). */
export interface AnalysisRequestV2 {
  submission: SubmissionData;
  ctx: AnalysisContext;
  segments: TranscriptSegment[];
  rules: RuleRow[];
  frames: FrameInput[];
  duration: number | null;
}

export interface AnalysisResultV2 {
  /** Merged output of the batches that validated; null when none did. */
  output: ModelOutputV2 | null;
  /** Batches whose output stayed invalid (or was refused for safety) on every provider (coverage becomes partial). */
  batchesFailed: number;
  batches: number;
  /** Source frames covered by batches that validated (merged duplicates count once per source frame). */
  framesAnalyzed?: number;
  /** Frame times actually attached to validated batches (evidence grounding checks timestamps against them). */
  frameTimes?: number[];
  provider: string;
  model: string;
  usage: TokenUsage;
  raw: unknown[];
  attempts: number;
  fallback: boolean;
  trace: TraceEntry[];
  /** Why batches failed (e.g. "invalid_output", "safety_blocked"). */
  failures?: string[];
}

/** What the analyze function needs from the AI layer (real chain or the test-only deterministic engine). */
export interface AnalysisEngine {
  readonly name: string;
  /** `ledger` collects every provider attempt of the job (metering, cost, provider trace). */
  analyzeV2(req: AnalysisRequestV2, ledger?: Ledger): Promise<AnalysisResultV2>;
  transcribe(audio: Blob, fileName: string, ledger?: Ledger, opts?: TranscribeOptions): Promise<TranscriptionResult>;
  /** Optional: starts loading frames that a later analyzeV2 will need. Never throws. */
  prefetchFrames?(frames: FrameInput[]): void;
}

export class ProviderError extends Error {
  constructor(
    message: string,
    public readonly retryable: boolean,
    public readonly status?: number,
    /** Classified provider failure (code, status, error type, request id). */
    public readonly info?: ProviderErrorInfo,
  ) {
    super(message);
  }
}
