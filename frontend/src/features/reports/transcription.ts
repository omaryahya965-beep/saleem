// What the report says about a video's speech (VIDEO bug, 2026-11-29). The analysis stores the transcription state in
// analysis_runs.step_outputs.transcription (backend/supabase/functions/_shared/pipeline/transcription.ts). «No speech»
// is shown only when the analysis established it; a failure, an unconfirmed empty answer or the test engine (which
// never transcribes) is never presented as «لا يوجد كلام في المقطع».

export type TranscriptionState =
  | "transcribing"
  | "completed"
  | "requires_review"
  | "partial"
  | "no_speech"
  | "no_audio_track"
  | "extraction_failed"
  | "audio_missing"
  | "provider_failed"
  | "not_performed_test_mode"
  | "unknown";

const STATES = new Set<string>([
  "transcribing",
  "completed",
  "requires_review",
  "partial",
  "no_speech",
  "no_audio_track",
  "extraction_failed",
  "audio_missing",
  "provider_failed",
  "not_performed_test_mode",
]);
const ASSESSED = new Set<TranscriptionState>([
  "completed",
  "requires_review",
  "partial",
  "no_speech",
  "no_audio_track",
]);

export interface TranscriptionView {
  state: TranscriptionState;
  /** The spoken content was established (a transcript, or reliable evidence of none). */
  assessed: boolean;
  /** The run used the isolated stack's deterministic test engine: no AI provider was called. */
  testMode: boolean;
  /** Machine reason (no_speech_unconfirmed, low_confidence, provider error code…), for the explanation. */
  reason: string | null;
}

interface RunLike {
  audio_mode?: string | null;
  asr_provider?: string | null;
  llm_provider?: string | null;
  step_outputs?: unknown;
}

/** True when the run was produced by the deterministic test engine (SALEEM_TEST_PROVIDER=deterministic). */
export function isTestModeRun(run: RunLike | null | undefined): boolean {
  return run?.llm_provider === "test" || run?.asr_provider === "test";
}

export function transcriptionView(
  kind: string,
  run: RunLike | null | undefined,
  segments: readonly { start: number; uncertain?: boolean }[],
): TranscriptionView | null {
  if (kind !== "video") return null;
  const testMode = isTestModeRun(run);
  const outputs = (run?.step_outputs ?? {}) as Record<string, unknown>;
  const stored = (outputs["transcription"] ?? null) as {
    status?: unknown;
    assessed?: unknown;
    reason?: unknown;
  } | null;
  const reason = typeof stored?.reason === "string" ? stored.reason : null;
  if (typeof stored?.status === "string" && STATES.has(stored.status)) {
    const state = stored.status as TranscriptionState;
    // A transcript in the database is always shown, whatever the stored state says.
    const assessed =
      segments.length > 0 ||
      (typeof stored.assessed === "boolean" ? stored.assessed : ASSESSED.has(state));
    return { state, assessed, testMode, reason };
  }
  // Runs from before the fix: infer from what they stored.
  if (segments.length)
    return {
      state: segments.some((s) => s.uncertain) ? "requires_review" : "completed",
      assessed: true,
      testMode,
      reason: null,
    };
  // The old test engine stored an empty transcript and «music_no_speech»: it never listened.
  if (testMode)
    return { state: "not_performed_test_mode", assessed: false, testMode, reason: null };
  if (outputs["transcription_failed"] === true)
    return { state: "provider_failed", assessed: false, testMode, reason: null };
  // An older analysis decided «no speech» from a single provider answer: shown, with a hint to re-run and verify.
  if (run?.audio_mode === "no_audio")
    return { state: "no_audio_track", assessed: true, testMode, reason: "legacy" };
  if (run?.audio_mode === "music_no_speech")
    return { state: "no_speech", assessed: true, testMode, reason: "legacy" };
  return { state: "unknown", assessed: false, testMode, reason: null };
}
