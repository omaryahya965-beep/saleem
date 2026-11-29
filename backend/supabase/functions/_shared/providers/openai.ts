// OpenAI adapters (fallback links of the chain), restored from e6ee369^ and modernised: plain fetch (no SDK), the
// Responses API with strict JSON-schema output, images as data URLs, and the audio transcriptions endpoint. One
// request per call, no retry: the chain decides. OpenAI never receives a raw video: the analysis sends extracted frames
// plus the transcript, and transcription sends the browser's WAV (or the original MP4/WebM container).
import { SchemaError } from "../pipeline/schema.ts";
import type { TokenUsage } from "../types.ts";
import { classifyProviderError } from "./errors.ts";
import { IMAGE_TYPES, inputError } from "./media.ts";
import { scoredFromWhisper } from "./transcript.ts";
import {
  ProviderError, type AdapterAnswer, type ContentPart, type GenerateRequest, type ProviderAdapter, type ThinkingLevel, type TranscriptionResult,
} from "./types.ts";

export const OPENAI_API = "https://api.openai.com/v1";
/**
 * GPT-6.2 Sol: OpenAI's current "balance intelligence and cost" model (models page, 2026-11-29): text + image input,
 * structured outputs, Responses API, $2 / $10 per 1M tokens (same price as gpt-6.1-sol, newer knowledge cutoff).
 */
export const OPENAI_DEFAULT_MODEL = "gpt-6.2-sol";
/**
 * whisper-1 is the only transcription model whose API returns segment timestamps (verbose_json +
 * timestamp_granularities) that the timed evidence checks need. OpenAI deprecated it (shutdown 2027-02-26); its
 * replacement gpt-transcribe returns text without timestamps, so it cannot feed the evidence checks (see segmented).
 */
export const OPENAI_DEFAULT_TRANSCRIPTION_MODEL = "whisper-1";
export const OPENAI_MODEL_RE = /^[a-z0-9][a-z0-9._-]{1,63}$/;
/** Containers the transcriptions endpoint reads (QuickTime is not one of them). */
export const OPENAI_AUDIO_TYPES = ["audio/wav", "audio/x-wav", "audio/mpeg", "audio/mp3", "audio/mp4", "audio/m4a", "audio/x-m4a", "audio/ogg", "audio/flac", "audio/webm", "video/mp4", "video/webm"];
export const OPENAI_MAX_AUDIO_BYTES = 25 * 1024 * 1024;

export interface OpenAIOptions {
  fetch?: typeof fetch;
}

function missingKey(): never {
  throw new ProviderError("OPENAI_API_KEY is not set", false, undefined, { code: "missing_key", status: null, type: "missing_key", requestId: null, detail: "OPENAI_API_KEY is not set" });
}

async function post(fetcher: typeof fetch, url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetcher(url, { ...init, signal: ctrl.signal });
  } catch {
    // Network error or our timeout. The message may contain the URL; it is never stored.
    throw new ProviderError("OpenAI request failed (network or timeout)", true, undefined, classifyProviderError(null, ""));
  } finally {
    clearTimeout(timer);
  }
}

async function failure(res: Response): Promise<ProviderError> {
  const info = classifyProviderError(res.status, await res.text(), res.headers.get("x-request-id"));
  const retryable = info.code === "provider_down" || info.code === "rate_limited" || info.code === "overloaded";
  return new ProviderError(`OpenAI request failed (${info.code}, HTTP ${res.status})`, retryable, res.status, info);
}

/**
 * OpenAI strict structured output needs every object closed (additionalProperties: false) with all properties
 * required; a property that was optional becomes nullable. The server-side validators stay authoritative.
 */
export function strictSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(strictSchema);
  if (!schema || typeof schema !== "object") return schema;
  const s = { ...(schema as Record<string, unknown>) };
  for (const k of ["items", "anyOf", "oneOf"]) if (s[k]) s[k] = strictSchema(s[k]);
  if (s.properties && typeof s.properties === "object") {
    const required = new Set((s.required as string[] | undefined) ?? []);
    const props: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(s.properties as Record<string, unknown>)) {
      const child = strictSchema(v) as Record<string, unknown>;
      if (!required.has(k) && child && typeof child.type === "string") {
        child.type = [child.type, "null"];
        // An enum must list null too, or the "optional" property could never be left empty.
        if (Array.isArray(child.enum) && !child.enum.includes(null)) child.enum = [...child.enum, null];
      }
      props[k] = child;
    }
    s.properties = props;
    s.required = Object.keys(props);
    s.additionalProperties = false;
  }
  return s;
}

const EFFORT: Record<ThinkingLevel, string> = { LOW: "low", MEDIUM: "medium", HIGH: "high" };

interface ResponsesOutput {
  output?: { type: string; content?: { type: string; text?: string; refusal?: string }[] }[];
  output_text?: string;
  usage?: { input_tokens?: number; output_tokens?: number; input_tokens_details?: { cached_tokens?: number }; output_tokens_details?: { reasoning_tokens?: number } };
  status?: string;
  incomplete_details?: { reason?: string };
}

const safety = (type: string) =>
  new ProviderError("OpenAI declined the content (safety)", false, undefined, { code: "safety_blocked", status: null, type, requestId: null, detail: "OpenAI declined the content under its safety policy." });

/** Generation link: the Responses API. */
export class OpenAIAdapter implements ProviderAdapter {
  readonly provider = "openai" as const;
  readonly canGenerate = true;
  readonly canTranscribe = false;
  private readonly fetcher: typeof fetch;
  /** Parameters this model rejected once (e.g. reasoning on a non-reasoning model): not sent again. */
  private readonly unsupported = new Set<string>();

  constructor(private readonly key: string, readonly model: string = OPENAI_DEFAULT_MODEL, opts: OpenAIOptions = {}) {
    if (!key.trim() || /^(your[_-]|<|sk-\.\.\.)/i.test(key)) missingKey();
    if (!OPENAI_MODEL_RE.test(model)) inputError("Invalid OPENAI_MODEL");
    this.fetcher = opts.fetch ?? fetch;
  }

  accepts(mime: string): boolean {
    return IMAGE_TYPES.includes(mime);
  }

  transcribes(): boolean {
    return false;
  }

  transcribe(): Promise<TranscriptionResult> {
    return Promise.reject(new ProviderError("not a transcription model", false, undefined, { code: "unsupported_capability", status: null, type: null, requestId: null, detail: "not a transcription model" }));
  }

  private body(req: GenerateRequest<unknown>, parts: ContentPart[]) {
    const content = parts.map((p) => "media" in p
      // "high": frames are ≤ 768 px and carry small disclosure text that "low" (fit into 512 px) could make unreadable.
      ? { type: "input_image", image_url: `data:${p.media.mime};base64,${p.media.data}`, detail: "high" }
      : { type: "input_text", text: p.text });
    return {
      model: this.model,
      instructions: req.system,
      input: [{ role: "user", content }],
      ...(req.schema ? { text: { format: { type: "json_schema", name: `saleem_${req.operation}`, strict: true, schema: strictSchema(req.schema) } } } : {}),
      max_output_tokens: req.maxOutputTokens ?? 12_000,
      ...(!this.unsupported.has("reasoning") ? { reasoning: { effort: EFFORT[req.thinking ?? "LOW"] } } : {}),
      // Reasoning models (GPT-6.x) reject temperature (seen live, 2026-11-29: one wasted HTTP 400 per Fix/Studio call),
      // so it is sent only to a model that refused the reasoning parameter.
      ...(req.temperature !== undefined && this.unsupported.has("reasoning") && !this.unsupported.has("temperature") ? { temperature: req.temperature } : {}),
      store: false,
    };
  }

  async generate(req: GenerateRequest<unknown>, parts: ContentPart[], timeoutMs: number): Promise<AdapterAnswer> {
    if (parts.some((p) => "media" in p && !this.accepts(p.media.mime))) inputError("OpenAI accepts only images inline");
    const started = Date.now();
    let res: Response;
    for (let tries = 0; ; tries++) {
      res = await post(this.fetcher, `${OPENAI_API}/responses`, {
        method: "POST",
        headers: { Authorization: `Bearer ${this.key.trim()}`, "Content-Type": "application/json" },
        body: JSON.stringify(this.body(req, parts)),
      }, Math.max(1_000, timeoutMs - (Date.now() - started)));
      // A parameter this model does not take (reasoning on a non-reasoning model, temperature on a reasoning one)
      // is dropped once and the same request is sent again; any other 400 is final.
      if (res.status !== 400 || tries > 1) break;
      const text = await res.clone().text();
      const param = ["reasoning", "temperature"].find((p) => text.includes(p) && !this.unsupported.has(p));
      if (!param) break;
      this.unsupported.add(param);
      console.warn(JSON.stringify({ event: "openai_param_unsupported", model: this.model, param }));
    }
    if (!res.ok) throw await failure(res);
    const data = (await res.json()) as ResponsesOutput;
    const usage: TokenUsage = {
      input_tokens: data.usage?.input_tokens ?? 0,
      output_tokens: data.usage?.output_tokens ?? 0,
      cached_input_tokens: data.usage?.input_tokens_details?.cached_tokens ?? 0,
      thinking_tokens: data.usage?.output_tokens_details?.reasoning_tokens ?? 0,
    };
    if (data.status === "incomplete") {
      if (data.incomplete_details?.reason === "content_filter") throw safety("content_filter");
      const e = new SchemaError(`OpenAI response incomplete (${data.incomplete_details?.reason ?? "unknown"})`);
      e.usage = usage;
      e.truncated = data.incomplete_details?.reason === "max_output_tokens";
      throw e;
    }
    let text = typeof data.output_text === "string" ? data.output_text : "";
    for (const item of data.output ?? []) {
      if (item.type !== "message") continue;
      for (const c of item.content ?? []) {
        if (c.type === "refusal") throw safety("refusal");
        if (!text && c.type === "output_text" && c.text) text = c.text;
      }
    }
    return { text, usage };
  }
}

/** Transcription link: /audio/transcriptions with a model that returns segment timestamps. */
export class OpenAITranscriber implements ProviderAdapter {
  readonly provider = "openai" as const;
  readonly canGenerate = false;
  readonly canTranscribe = true;
  private readonly fetcher: typeof fetch;

  constructor(private readonly key: string, readonly model: string = OPENAI_DEFAULT_TRANSCRIPTION_MODEL, opts: OpenAIOptions = {}) {
    if (!key.trim() || /^(your[_-]|<|sk-\.\.\.)/i.test(key)) missingKey();
    if (!OPENAI_MODEL_RE.test(model)) inputError("Invalid OPENAI_TRANSCRIPTION_MODEL");
    this.fetcher = opts.fetch ?? fetch;
  }

  /** Only models that return segment timestamps can feed the timed evidence checks. */
  get segmented(): boolean {
    return this.model.startsWith("whisper") || this.model.includes("diarize");
  }

  accepts(): boolean {
    return false;
  }

  transcribes(mime: string): boolean {
    return this.segmented && OPENAI_AUDIO_TYPES.includes(mime);
  }

  generate(): Promise<AdapterAnswer> {
    return Promise.reject(new ProviderError("not a generation model", false, undefined, { code: "unsupported_capability", status: null, type: null, requestId: null, detail: "not a generation model" }));
  }

  async transcribe(audio: Blob, fileName: string, timeoutMs: number): Promise<TranscriptionResult> {
    if (!audio.size || audio.size > OPENAI_MAX_AUDIO_BYTES) inputError("Audio must be nonempty and at most 25 MB");
    const form = new FormData();
    form.append("file", audio, fileName);
    form.append("model", this.model);
    form.append("language", "ar");
    if (this.model.includes("diarize")) {
      form.append("response_format", "diarized_json");
      form.append("chunking_strategy", "auto");
    } else {
      form.append("response_format", "verbose_json");
      form.append("timestamp_granularities[]", "segment");
      form.append("prompt", "مقطع باللهجة السعودية لصانع محتوى، قد يتضمن إعلاناً أو كود خصم.");
    }
    const res = await post(this.fetcher, `${OPENAI_API}/audio/transcriptions`, { method: "POST", headers: { Authorization: `Bearer ${this.key.trim()}` }, body: form }, timeoutMs);
    if (!res.ok) throw await failure(res);
    let data: { text?: string; segments?: unknown[]; duration?: number };
    try {
      data = await res.json();
    } catch {
      throw new SchemaError("OpenAI transcription is not valid JSON");
    }
    if (!Array.isArray(data.segments ?? [])) throw new SchemaError("OpenAI transcription has no segment list");
    const scored = scoredFromWhisper((data.segments ?? []) as never[]);
    const segments = scored.map(({ start, end, text, uncertain }) => ({ start, end, text, ...(uncertain ? { uncertain } : {}) }));
    return {
      full_text: segments.map((s) => s.text).join(" "), segments, scored, provider: this.provider, model: this.model,
      seconds: Number(data.duration ?? segments.at(-1)?.end ?? 0), requires_human_review: scored.some((s) => s.uncertain),
    };
  }
}

/** Free models/{id} request (no generation, no billing) for diagnostics. */
export async function probeOpenAI(key: string, model: string, fetcher: typeof fetch = fetch) {
  const res = await fetcher(`${OPENAI_API}/models/${encodeURIComponent(model)}`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(10_000) });
  const body = await res.text();
  if (res.ok) return { status: res.status, error_code: null };
  return { status: res.status, error_code: classifyProviderError(res.status, body).code };
}
