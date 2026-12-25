// Shared model-output helpers. The analysis schema itself is v2 (schema-v2.ts); we always validate server-side
// because providers can drift and model output is never trusted blindly.
import type { TokenUsage } from "../types.ts";

export const PROMPT_VERSION = "v5-2026-11";

/**
 * How the model is asked and how it answers. Both cover exactly the same rules and evidence:
 * - standard: one rule_results entry with a reason for every rule (in use since v5);
 * - compact:  passed rules are a list of codes, entries with a reason only for the others; the rules come before the
 *   advertisement, so providers can reuse the unchanged part of the request. Fewer output tokens, which is what an
 *   analysis waits for. ANALYSIS_PROFILE=compact switches it on; it stays off until it passes the real-model accuracy
 *   comparison (qa/round-4).
 */
export type AnalysisProfile = "standard" | "compact";
export const analysisProfile = (env: (k: string) => string | undefined): AnalysisProfile =>
  env("ANALYSIS_PROFILE")?.trim().toLowerCase() === "compact" ? "compact" : "standard";
export const promptVersion = (p: AnalysisProfile): string => (p === "compact" ? "v6-compact-2026-12" : PROMPT_VERSION);

/** An answer that does not match the expected structure. `usage` = tokens the provider still consumed. */
export class SchemaError extends Error {
  usage?: TokenUsage;
  /** The answer was cut off at the output-token limit: re-prompting the same model would pay for the same cut. */
  truncated?: boolean;
}

/** Parses model text into JSON, tolerating code fences. */
export function parseModelJson(text: string): unknown {
  const cleaned = text.replace(/^\s*```(?:json)?/i, "").replace(/```\s*$/, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    throw new SchemaError("model output is not valid JSON");
  }
}
