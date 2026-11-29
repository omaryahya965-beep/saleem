// TEST-ONLY deterministic engine (D211). Enabled solely by SALEEM_TEST_PROVIDER=deterministic, which the isolated
// test stack (scripts/isolated-stack.mjs) sets and no deployed project does; refused when SUPABASE_URL is a hosted
// supabase.co project. No network call is made: transcription returns no speech (a transcript already stored for
// the version is reused by the pipeline) and the model step returns a valid output that answers «passed» for every
// model-evaluated rule with no findings, so only SALEEM's deterministic rule engine produces findings and local
// flows keep their pre-D233 outcomes. Runs are recorded as provider «test», model «deterministic-test», never as a
// real provider.
import { modelRules } from "./prompt.ts";
import type { Ledger } from "./ledger.ts";
import type { AnalysisEngine, AnalysisRequestV2, AnalysisResultV2, TranscriptionResult } from "./types.ts";

export const TEST_MODEL = "deterministic-test";

export function testProviderMode(env: (k: string) => string | undefined): boolean {
  if (env("SALEEM_TEST_PROVIDER") !== "deterministic") return false;
  return !/\.supabase\.co/i.test(env("SUPABASE_URL") ?? "");
}

export class DeterministicEngine implements AnalysisEngine {
  readonly name = "test";
  transcribe(_audio: Blob, _fileName: string, _ledger?: Ledger): Promise<TranscriptionResult> {
    return Promise.resolve({ full_text: "", segments: [], scored: [], provider: "test", model: TEST_MODEL, seconds: 0, requires_human_review: false });
  }
  analyzeV2(req: AnalysisRequestV2, _ledger?: Ledger): Promise<AnalysisResultV2> {
    return Promise.resolve({
      output: {
        schema_version: 2,
        classification: { is_advertisement: "unclear", language: "ar", detected_product_type: null },
        signals: [],
        ocr: [],
        rule_results: modelRules(req.rules).map((r) => ({ rule_code: r.code, outcome: "passed" as const, reason: "deterministic-test" })),
        findings: [],
      },
      batchesFailed: 0,
      batches: 1,
      framesAnalyzed: req.frames.length,
      frameTimes: req.frames.map((f) => f.t),
      provider: "test",
      model: TEST_MODEL,
      usage: { input_tokens: 0, output_tokens: 0 },
      raw: [],
      attempts: 0,
      fallback: false,
      trace: [],
    });
  }
}
