// Shared model-output helpers. The analysis schema itself is v2 (schema-v2.ts); we always validate server-side
// because providers can drift and model output is never trusted blindly.
import type { TokenUsage } from "../types.ts";

export const PROMPT_VERSION = "v5-2026-11";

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
