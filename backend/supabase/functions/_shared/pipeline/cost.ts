// Cost estimation from recorded usage (USD per 1M tokens, or per audio minute). Unknown prices are null, never $0.
// Override per model with PRICE_<MODEL>="in,cached,out" (per 1M tokens) if prices change.
//   OpenAI: https://developers.openai.com/api/docs/pricing (standard tier, short context ≤ 272K input tokens) and the
//           model pages (developers.openai.com/api/docs/models/<id>), checked 2026-11-29.
//   Google: https://aistudio.google.com/docs/pricing (paid tier, Standard), checked 2026-11-29.
// Long-context tiers (OpenAI > 272K input tokens: 2× input/cache, 1.5× output) are not modelled: SALEEM requests stay
// far below that (an analysis batch is ~10–40K tokens).

import type { TokenUsage } from "../types.ts";

interface Price {
  input: number;
  cached: number;
  output: number;
  /** Audio input when it is priced differently from text/image/video input (Gemini Flash-Lite, 2.5 Flash). */
  audioInput?: number;
  audioCached?: number;
}

export const TEXT_PRICES: Record<string, Price> = {
  // OpenAI GPT-6.x, standard tier (checked 2026-11-29).
  "gpt-6.2-sol": { input: 2.0, cached: 0.1, output: 10.0 },
  "gpt-6.1-sol": { input: 2.0, cached: 0.1, output: 10.0 },
  "gpt-6-sol": { input: 2.0, cached: 0.2, output: 10.0 },
  "gpt-6.1-terra": { input: 1.0, cached: 0.05, output: 5.0 },
  "gpt-6-luna": { input: 0.1, cached: 0.01, output: 0.5 },
  "gpt-6.2-astra": { input: 8.0, cached: 0.4, output: 40.0 },
  "gpt-6-astra": { input: 10.0, cached: 1.0, output: 50.0 },
  // Gemini, Standard tier: output includes thinking tokens. 3.8 and 3.6 Flash: one price for every input modality,
  // doubling on 2027-01-01 (below). gemini-3.5-flash and gemini-3.7-flash are served but have no listed price: unknown.
  "gemini-3.8-flash": { input: 0.75, cached: 0.075, output: 3.75 },
  "gemini-3.6-flash": { input: 0.75, cached: 0.075, output: 3.75 },
  "gemini-3.5-flash-lite": { input: 0.30, cached: 0.03, output: 2.50 },
  "gemini-3.1-flash-lite": { input: 0.25, cached: 0.025, output: 1.5, audioInput: 0.5, audioCached: 0.05 },
  "gemini-3-flash-preview": { input: 0.50, cached: 0.05, output: 3.00, audioInput: 1.0, audioCached: 0.10 },
  "gemini-2.5-flash": { input: 0.30, cached: 0.03, output: 2.50, audioInput: 1.0, audioCached: 0.10 },
  "gemini-2.5-flash-lite": { input: 0.10, cached: 0.01, output: 0.40, audioInput: 0.30, audioCached: 0.03 },
  // Shut down by Google (models page, 2026-11-29); kept only so historical runs keep their recorded price basis.
  "gemini-2.0-flash": { input: 0.10, cached: 0.025, output: 0.40 },
  "gemini-1.5-flash": { input: 0.075, cached: 0.01875, output: 0.30 },
  "gemini-1.5-pro": { input: 1.25, cached: 0.3125, output: 5.00 },
};

/**
 * Per-minute transcription prices. whisper-1 and the gpt-4o-*-transcribe models are deprecated by OpenAI (shutdown
 * 2027-02-26); gpt-transcribe is the replacement but does not return segment timestamps (see openai.ts).
 */
export const AUDIO_PRICES_PER_MIN: Record<string, number> = {
  "whisper-1": 0.006,
  "gpt-4o-transcribe": 0.006,
  "gpt-4o-transcribe-diarize": 0.006,
  "gpt-transcribe": 0.0045,
  "gpt-4o-mini-transcribe": 0.003,
};

/** PRICE_<MODEL> env override name, e.g. PRICE_GEMINI_3_8_FLASH. */
export const priceEnvName = (model: string) => `PRICE_${model.toUpperCase().replace(/[^A-Z0-9]/g, "_")}`;

/** Google's announced price for 3.8/3.6 Flash from 2027-01-01 (pricing page above). */
const FLASH_2027: Price = { input: 1.5, cached: 0.15, output: 7.5 };

/** The price that applies to `model` at `at` (env override first), or null when it has no verified price. */
export function priceOf(model: string, override?: string, at = new Date()): Price | null {
  if (override) {
    const [input, cached, output] = override.split(",").map(Number);
    if ([input, cached, output].every((n) => Number.isFinite(n) && n! >= 0)) return { input: input!, cached: cached!, output: output! };
  }
  if ((model === "gemini-3.8-flash" || model === "gemini-3.6-flash") && at >= new Date("2027-01-01T00:00:00Z")) return FLASH_2027;
  return TEXT_PRICES[model] ?? null;
}

/**
 * USD for recorded token usage, or null when the model has no verified price (never reported as $0 / free).
 * `audio`: the input tokens are audio (transcription), priced separately where the provider does.
 */
export function textCost(model: string, usage: TokenUsage, override?: string, at = new Date(), opts: { audio?: boolean } = {}): number | null {
  const p = priceOf(model, override, at);
  if (!p) return null;
  const inPrice = opts.audio ? p.audioInput ?? p.input : p.input;
  const cachedPrice = opts.audio ? p.audioCached ?? p.cached : p.cached;
  const cached = usage.cached_input_tokens ?? 0;
  const fresh = Math.max(0, usage.input_tokens - cached);
  return (fresh * inPrice + cached * cachedPrice + usage.output_tokens * p.output) / 1_000_000;
}

/** USD for per-minute transcription, or null for a model without a verified per-minute price. */
export function audioCost(model: string, seconds: number): number | null {
  const perMin = AUDIO_PRICES_PER_MIN[model];
  return perMin === undefined ? null : (perMin * Math.max(0, seconds)) / 60;
}
