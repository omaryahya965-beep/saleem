// LIVE analysis for the opt-in eval scripts (provider-smoke, run-clips): the same provider chain and v2 rule engine as
// the analyze function, on the offline copy of the release rules. Costs real provider calls; never run in tests.
import { analysisEngine } from "../supabase/functions/_shared/providers/index.ts";
import { Ledger } from "../supabase/functions/_shared/providers/ledger.ts";
import { selectRules } from "../supabase/functions/_shared/rules/applicability.ts";
import { evaluate } from "../supabase/functions/_shared/pipeline/evaluate.ts";
import { buildContext, extractTexts } from "../supabase/functions/_shared/pipeline/context.ts";
import { ocrToOnScreen } from "../supabase/functions/_shared/pipeline/schema-v2.ts";
import type { SubmissionData, TranscriptSegment } from "../supabase/functions/_shared/types.ts";
import { releaseRules } from "./rules-v2.ts";

export const PACKS = ["sa-gmedia-creators", "sa-sdaia-ai", "sa-mc-ecommerce", "sa-sama-advertising", "sa-cma-securities", "sa-system"]
  .map((code) => ({ code, default_sectors: [], enabled_by_default: true, always_enabled: code === "sa-system" }));

export function liveEngine(env: (k: string) => string | undefined) {
  const engine = analysisEngine(env);
  if (!engine) throw new Error("No AI provider configured (GEMINI_API_KEY and/or OPENAI_API_KEY)");
  return engine;
}

/** Transcription + v2 analysis + rule engine for one ad; returns the report, the provider trace and the cost. */
export async function analyzeLive(env: (k: string) => string | undefined, input: {
  submission: SubmissionData;
  audio?: { blob: Blob; name: string } | null;
  segments?: TranscriptSegment[];
  frames: { t: number; url: string }[];
}) {
  const engine = liveEngine(env);
  const ledger = new Ledger();
  const rules = releaseRules();
  const asr = input.audio ? await engine.transcribe(input.audio.blob, input.audio.name, ledger) : null;
  const segments = asr?.segments ?? input.segments ?? [];
  const ctx = buildContext({ submission: input.submission, promotion: null, product: null, orgSettings: null, packs: PACKS, orgPacks: [] });
  const analysis = await engine.analyzeV2({ submission: input.submission, ctx, segments, rules: selectRules(ctx, rules).applicable, frames: input.frames, duration: input.submission.duration_seconds ?? null }, ledger);
  const onScreen = analysis.output ? ocrToOnScreen(analysis.output.ocr) : [];
  const result = evaluate({
    ctx, rules, texts: extractTexts(input.submission, segments, onScreen),
    legacy: { submission: input.submission, segments, onScreen, audioMode: segments.length ? "speech" : null },
    model: analysis.output, modelStatus: analysis.output ? "ok" : "invalid",
    media: {
      transcriptionFailed: false, framesTotal: input.frames.length, framesAnalyzed: analysis.framesAnalyzed ?? 0, batchesFailed: analysis.batchesFailed,
      speechNeedsReview: asr?.requires_human_review ?? false, duration: input.submission.duration_seconds ?? null, frameTimes: analysis.frameTimes ?? [],
    },
  });
  return { asr, segments, onScreen, analysis, result, trace: ledger.trace, cost: ledger.cost(env), tokens: ledger.tokens() };
}
