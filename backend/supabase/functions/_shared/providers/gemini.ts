// Google Gemini adapter (one provider/model link of the chain). One request per call, no retry: failover, retries,
// deadlines and the circuit breaker live in chain.ts. The rulebook and deterministic checks stay provider-independent.
import { GoogleGenAI, type GenerateContentParameters, type GenerateContentResponse, type Part } from "@google/genai";
import { SchemaError } from "../pipeline/schema.ts";
import type { TokenUsage } from "../types.ts";
import { classifyProviderError } from "./errors.ts";
import { base64, IMAGE_TYPES, inputError } from "./media.ts";
import {
  ProviderError, type AdapterAnswer, type ContentPart, type GenerateRequest, type ProviderAdapter, type ThinkingLevel, type TranscriptionResult,
} from "./types.ts";
import { parseTranscript, TRANSCRIPT_SCHEMA, TRANSCRIBE_INSTRUCTION, TRANSCRIBE_SYSTEM } from "./transcript.ts";

// Stable, multimodal Flash: https://aistudio.google.com/docs/models/gemini-3.8-flash
export const GEMINI_DEFAULT_MODEL = "gemini-3.8-flash";
export const GEMINI_MODEL_RE = /^gemini-[a-z0-9.-]+$/;
export const GEMINI_THINKING_LEVELS = ["LOW", "MEDIUM", "HIGH"] as const;
export const GEMINI_DEFAULT_THINKING: ThinkingLevel = "LOW";
/** Inline audio limit per request (the browser WAV of a 90 s clip is ~2.9 MB). */
export const GEMINI_MAX_MEDIA_BYTES = 8 * 1024 * 1024;
/** Audio, and the original video container when the browser could not extract a WAV (more tokens than a WAV). */
export const GEMINI_AUDIO_TYPES = ["audio/wav", "audio/x-wav", "audio/mpeg", "audio/mp3", "audio/mp4", "audio/aac", "audio/ogg", "audio/flac", "audio/webm", "video/mp4", "video/webm", "video/quicktime"];
/**
 * The media type Gemini's API names for a container: QuickTime is `video/mov` in Gemini's list of supported video
 * types (ai.google.dev, video understanding), and x-wav is `audio/wav`. Other types pass unchanged.
 */
export function geminiMediaType(mime: string): string {
  return mime === "audio/x-wav" ? "audio/wav" : mime === "video/quicktime" ? "video/mov" : mime;
}
const SAFETY_FINISH =new Set(["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "IMAGE_SAFETY"]);

export interface GeminiOptions {
  /** Injected transport (tests). Default: the Google Gen AI SDK with its own retry disabled. */
  generate?: (request: GenerateContentParameters) => Promise<GenerateContentResponse>;
  /** GEMINI_THINKING_LEVEL (LOW | MEDIUM | HIGH); anything else falls back to LOW. */
  thinkingLevel?: string;
}

/** Never propagate Google's exception message: it may contain a URL, key, or signed media URL. */
export function geminiError(error: unknown): ProviderError {
  if (error instanceof ProviderError) return error;
  const e = error as { status?: unknown; message?: unknown } | null;
  const status = typeof e?.status === "number" && Number.isFinite(e.status) ? e.status : null;
  const message = typeof e?.message === "string" ? e.message : "";
  // Classify from the message, but never store it: only the code leaves this function.
  const code = /invalid api key/i.test(message) ? "invalid_key" : classifyProviderError(status, message).code;
  const retryable = code === "rate_limited" || code === "provider_down" || code === "overloaded";
  return new ProviderError(`Gemini request failed (${code}${status ? `, HTTP ${status}` : ""})`, retryable, status ?? undefined,
    { code, status, type: null, requestId: null, detail: "Gemini request failed; inspect provider settings and quota." });
}

export const thinkingLevel = (raw: string | undefined): ThinkingLevel => {
  const level = raw?.trim().toUpperCase() ?? "";
  return (GEMINI_THINKING_LEVELS as readonly string[]).includes(level) ? level as ThinkingLevel : GEMINI_DEFAULT_THINKING;
};

const toPart = (p: ContentPart): Part => ("media" in p ? { inlineData: { mimeType: p.media.mime, data: p.media.data } } : { text: p.text });

export class GeminiAdapter implements ProviderAdapter {
  readonly provider = "gemini" as const;
  readonly canGenerate = true;
  readonly canTranscribe = true;
  readonly thinkingLevel: ThinkingLevel;
  private readonly send: NonNullable<GeminiOptions["generate"]>;

  constructor(key: string, readonly model: string = GEMINI_DEFAULT_MODEL, options: GeminiOptions = {}) {
    if (!key.trim() || /^(your[_-]|<)/i.test(key)) throw new ProviderError("GEMINI_API_KEY is not set", false, undefined, { code: "missing_key", status: null, type: "missing_key", requestId: null, detail: "GEMINI_API_KEY is not set" });
    if (!GEMINI_MODEL_RE.test(model)) inputError("Invalid GEMINI_MODEL");
    this.thinkingLevel = thinkingLevel(options.thinkingLevel);
    const client = options.generate ? null : new GoogleGenAI({ apiKey: key.trim(), httpOptions: { retryOptions: { attempts: 1 } } });
    this.send = options.generate ?? ((request) => client!.models.generateContent(request));
  }

  accepts(mime: string): boolean {
    return IMAGE_TYPES.includes(mime) || GEMINI_AUDIO_TYPES.includes(mime);
  }

  transcribes(mime: string): boolean {
    return GEMINI_AUDIO_TYPES.includes(mime);
  }

  async generate(req: GenerateRequest<unknown>, parts: ContentPart[], timeoutMs: number): Promise<AdapterAnswer> {
    // Length of what is sent, without serialising up to 16 MB of base64 just to measure it.
    const size = parts.reduce((n, p) => n + ("media" in p ? p.media.data.length : p.text.length), req.system.length);
    if (size > 16 * 1024 * 1024) inputError("Gemini request exceeds the inline request budget");
    const ctrl = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let response: GenerateContentResponse;
    try {
      response = await Promise.race([
        this.send({
          model: this.model,
          contents: [{ role: "user", parts: parts.map(toPart) }],
          config: {
            systemInstruction: req.system,
            ...(req.schema ? { responseMimeType: "application/json", responseJsonSchema: req.schema } : {}),
            maxOutputTokens: req.maxOutputTokens ?? 12_000,
            ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
            automaticContinuation: false,
            abortSignal: ctrl.signal,
            // The SDK sends this as X-Server-Timeout; a tight value makes Google answer 504 (deadline exceeded).
            httpOptions: { timeout: timeoutMs, retryOptions: { attempts: 1 } },
            thinkingConfig: { thinkingLevel: (req.thinking ?? this.thinkingLevel) as never },
          },
        }),
        // Also times out when a transport ignores its abort signal.
        new Promise<never>((_, reject) => { timer = setTimeout(() => { ctrl.abort(); reject(geminiError(null)); }, timeoutMs); }),
      ]);
    } catch (e) {
      throw geminiError(e);
    } finally {
      clearTimeout(timer);
      ctrl.abort();
    }
    const u = response.usageMetadata;
    const usage: TokenUsage = {
      input_tokens: u?.promptTokenCount ?? 0,
      output_tokens: (u?.candidatesTokenCount ?? 0) + (u?.thoughtsTokenCount ?? 0),
      cached_input_tokens: u?.cachedContentTokenCount ?? 0,
      thinking_tokens: u?.thoughtsTokenCount ?? 0,
    };
    const candidate = response.candidates?.[0];
    const finish = String(candidate?.finishReason ?? "");
    // A safety refusal is final: the chain never sends the same content to another provider to get round it.
    if (response.promptFeedback?.blockReason || SAFETY_FINISH.has(finish)) {
      throw new ProviderError("Gemini declined the content (safety)", false, undefined, { code: "safety_blocked", status: null, type: String(response.promptFeedback?.blockReason ?? finish), requestId: null, detail: "Gemini declined the content under its safety policy." });
    }
    const invalid = (message: string): never => { const e = new SchemaError(message); e.usage = usage; e.truncated = finish === "MAX_TOKENS"; throw e; };
    if (finish !== "STOP") invalid(`Gemini response missing or incomplete (${finish || "no candidate"}); no compliance result produced`);
    const text = candidate!.content?.parts?.filter((p) => !p.thought && typeof p.text === "string").map((p) => p.text).join("") ?? "";
    if (text.length > 200_000) invalid("Gemini response too large");
    return { text, usage };
  }

  async transcribe(audio: Blob, _fileName: string, timeoutMs: number): Promise<TranscriptionResult> {
    const mime = audio.type.split(";")[0]!.toLowerCase();
    if (!this.transcribes(mime)) inputError("Unsupported audio format; upload a clip with browser-decodable audio");
    // Over the inline limit: not this provider's input (OpenAI accepts up to 25 MB), so the chain moves on.
    if (!audio.size || audio.size > GEMINI_MAX_MEDIA_BYTES) {
      throw new ProviderError("Audio is empty or over Gemini's inline limit", false, 413, { code: "unsupported_capability", status: 413, type: "media_too_large", requestId: null, detail: "Audio must be nonempty and at most 8 MiB for Gemini" });
    }
    const req: GenerateRequest<unknown> = { operation: "transcription", system: TRANSCRIBE_SYSTEM, parts: [], schema: TRANSCRIPT_SCHEMA, parse: (x) => x };
    const parts: ContentPart[] = [
      { text: TRANSCRIBE_INSTRUCTION },
      { media: { mime: geminiMediaType(mime), data: base64(new Uint8Array(await audio.arrayBuffer())) } },
    ];
    const answer = await this.generate(req, parts, timeoutMs);
    let parsed: ReturnType<typeof parseTranscript>;
    try {
      parsed = parseTranscript(answer.text);
    } catch (e) {
      if (e instanceof SchemaError) e.usage = answer.usage;
      throw e;
    }
    const segments = parsed.segments.map(({ start, end, text, uncertain }) => ({ start, end, text, ...(uncertain ? { uncertain } : {}) }));
    return {
      full_text: segments.map((s) => s.text).join(" "), segments, scored: parsed.segments, provider: this.provider, model: this.model,
      seconds: segments.at(-1)?.end ?? 0, usage: answer.usage, requires_human_review: parsed.requires_human_review,
    };
  }
}

/** Free models.get request (no generation, no billing): HTTP status and classified code for diagnostics. */
export async function probeGemini(key: string, model: string, fetcher: typeof fetch = fetch) {
  const res = await fetcher(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}`, { headers: { "x-goog-api-key": key }, signal: AbortSignal.timeout(10_000) });
  const body = await res.text();
  if (res.ok) return { status: res.status, error_code: null };
  return { status: res.status, error_code: classifyProviderError(res.status, body).code };
}
