// Provider registry (D233). Server-side env only; values are never logged or returned.
//   AI_PROVIDER_CHAIN          order of providers, default "gemini,openai" (unknown names are ignored)
//   GEMINI_API_KEY             Gemini key; GEMINI_MODEL (default gemini-3.8-flash), GEMINI_FALLBACK_MODEL (optional),
//                              GEMINI_THINKING_LEVEL (LOW | MEDIUM | HIGH)
//   ANALYSIS_PROFILE           standard (default) | compact, see pipeline/schema.ts
//   OPENAI_API_KEY             OpenAI key; OPENAI_MODEL (default gpt-6.2-sol), OPENAI_TRANSCRIPTION_MODEL (whisper-1)
// A provider without a key is simply not in the chain. Legacy LLM_PROVIDER / TRANSCRIPTION_PROVIDER are not read.
import { GeminiAdapter, GEMINI_DEFAULT_MODEL, GEMINI_MODEL_RE, thinkingLevel, type GeminiOptions } from "./gemini.ts";
import { OpenAIAdapter, OpenAITranscriber, OPENAI_DEFAULT_MODEL, OPENAI_DEFAULT_TRANSCRIPTION_MODEL, OPENAI_MODEL_RE, type OpenAIOptions } from "./openai.ts";
import { ProviderChain, type ChainOptions } from "./chain.ts";
import { analysisProfile } from "../pipeline/schema.ts";
import { ChainAnalysisEngine } from "./analysis.ts";
import { DeterministicEngine, testProviderMode } from "./deterministic.ts";
import type { AnalysisEngine, ProviderAdapter, ProviderName } from "./types.ts";
export { testProviderMode } from "./deterministic.ts";

export type Env = (key: string) => string | undefined;

const isKey = (v: string | undefined) => Boolean(v?.trim() && !/^(your[_-]|<|sk-\.\.\.)/i.test(v.trim()));

/** Non-secret configuration of every provider (diagnostics, run rows). */
export function providerConfig(env: Env) {
  const order = (env("AI_PROVIDER_CHAIN") ?? "gemini,openai").split(",").map((s) => s.trim().toLowerCase())
    .filter((p): p is ProviderName => p === "gemini" || p === "openai");
  const geminiModel = env("GEMINI_MODEL")?.trim() || GEMINI_DEFAULT_MODEL;
  const fallback = env("GEMINI_FALLBACK_MODEL")?.trim();
  const openaiModel = env("OPENAI_MODEL")?.trim() || OPENAI_DEFAULT_MODEL;
  const asrModel = env("OPENAI_TRANSCRIPTION_MODEL")?.trim() || OPENAI_DEFAULT_TRANSCRIPTION_MODEL;
  return {
    chain: [...new Set(order.length ? order : (["gemini", "openai"] as ProviderName[]))],
    gemini: {
      configured: isKey(env("GEMINI_API_KEY")),
      model: geminiModel,
      fallback_model: fallback && fallback !== geminiModel && GEMINI_MODEL_RE.test(fallback) ? fallback : null,
      thinking_level: thinkingLevel(env("GEMINI_THINKING_LEVEL")),
      valid_model: GEMINI_MODEL_RE.test(geminiModel),
    },
    openai: {
      configured: isKey(env("OPENAI_API_KEY")),
      model: openaiModel,
      transcription_model: asrModel,
      valid_model: OPENAI_MODEL_RE.test(openaiModel) && OPENAI_MODEL_RE.test(asrModel),
    },
  };
}

/** True when at least one provider of the chain has a key. */
export function hasAnyProvider(env: Env): boolean {
  const c = providerConfig(env);
  return c.chain.some((p) => c[p].configured);
}

/** The model a new job is expected to use (primary of the chain), for run rows created before any call. */
export function primaryModel(env: Env): { provider: ProviderName; model: string } | null {
  const c = providerConfig(env);
  const p = c.chain.find((x) => c[x].configured);
  return p ? { provider: p, model: c[p].model } : null;
}

export interface BuildOptions extends ChainOptions {
  gemini?: Omit<GeminiOptions, "thinkingLevel">;
  openai?: OpenAIOptions;
  /** Frame downloads (tests). */
  frameFetch?: typeof fetch;
}

/** Links in chain order: Gemini primary, Gemini fallback, OpenAI generation, OpenAI transcription. Null: none configured. */
export function aiChain(env: Env, opts: BuildOptions = {}): ProviderChain | null {
  const c = providerConfig(env);
  const links: ProviderAdapter[] = [];
  for (const p of c.chain) {
    if (!c[p].configured || !c[p].valid_model) continue;
    if (p === "gemini") {
      const key = env("GEMINI_API_KEY")!.trim();
      const o = { ...opts.gemini, thinkingLevel: c.gemini.thinking_level };
      links.push(new GeminiAdapter(key, c.gemini.model, o));
      if (c.gemini.fallback_model) links.push(new GeminiAdapter(key, c.gemini.fallback_model, o));
    } else {
      const key = env("OPENAI_API_KEY")!.trim();
      links.push(new OpenAIAdapter(key, c.openai.model, opts.openai), new OpenAITranscriber(key, c.openai.transcription_model, opts.openai));
    }
  }
  return links.length ? new ProviderChain(links, opts) : null;
}

/**
 * The analysis engine of the analyze function: the provider chain, or the test-only deterministic engine
 * (SALEEM_TEST_PROVIDER=deterministic, refused on hosted projects). Null when no provider is configured.
 */
export function analysisEngine(env: Env, opts: BuildOptions = {}): AnalysisEngine | null {
  if (testProviderMode(env)) return new DeterministicEngine();
  const chain = aiChain(env, opts);
  return chain ? new ChainAnalysisEngine(chain, { storageUrl: env("SUPABASE_URL"), fetch: opts.frameFetch }, analysisProfile(env)) : null;
}
