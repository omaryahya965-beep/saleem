// Transcription stage of the analyze pipeline (VIDEO bug, 2026-11-29). Decides what the clip's audio is, from what
// the server can verify, and never turns "we could not hear it" into "there is no speech":
//   - the browser's WAV and probe are hints from the uploader's browser: the WAV is checked (header, duration, actual
//     loudness) and replaced by the original container when it is missing, broken, truncated or silent;
//   - an empty or unreliable provider answer is verified: the next link of the chain is asked (Gemini primary →
//     Gemini alternative → OpenAI Whisper, each once), and «no speech» needs reliable evidence (server-measured
//     silence, the browser probe agreeing, or two independent models agreeing);
//   - every failure has its own state, and only assessed states let speech-dependent rules be evaluated.
// Storage and engine are injected, so the whole stage runs under Vitest with mocked providers.
import { containerHasAudio, inspectWav, mediaTypeOf, SILENT_PEAK_DB, withType, type WavInfo } from "../media/audio.ts";
import { TEST_MODE_NO_TRANSCRIPTION } from "../providers/deterministic.ts";
import type { Ledger } from "../providers/ledger.ts";
import { ProviderError, type AnalysisEngine, type TranscriptionResult } from "../providers/types.ts";
import { assessTranscript, type AudioMode, type AudioProbe, type FilterResult, type ScoredSegment } from "../rules/speech.ts";
import type { TranscriptSegment } from "../types.ts";
import { SchemaError } from "./schema.ts";

export type TranscriptionStatus =
  | "transcribing" // in progress (written before the provider call; a crash leaves it, and a resume transcribes again)
  | "completed" // speech transcribed reliably
  | "requires_review" // speech present but unclear, or an empty answer nobody could confirm
  | "partial" // speech transcribed, but part of it only with low confidence
  | "no_speech" // the audio was processed and reliable evidence says nobody speaks
  | "no_audio_track" // the container has no audio stream
  | "extraction_failed" // neither the browser's track nor the original file could be read for audio
  | "audio_missing" // the audio/media file the analysis needs is not in storage
  | "provider_failed" // every transcription provider failed (error, timeout, invalid answer, unsupported format)
  | "not_performed_test_mode"; // the isolated test stack's deterministic engine never transcribes

/** States in which the spoken content is known (a transcript, or reliable evidence that there is none). */
export const ASSESSED: ReadonlySet<TranscriptionStatus> = new Set(["completed", "requires_review", "partial", "no_speech", "no_audio_track"]);

export interface ProviderAnswer {
  provider: string;
  model: string;
  segments: number;
  words: number;
  /** Why verification refused it (empty_suspicious, low_confidence), or null when it was accepted. */
  refused: string | null;
}

export interface TranscriptionOutcome {
  status: TranscriptionStatus;
  /** The spoken content was established; false → speech-dependent rules cannot pass (coverage partial). */
  assessed: boolean;
  audioMode: AudioMode | null;
  segments: TranscriptSegment[];
  /** Speech is present but some of it is unclear: no finding on speech is a pass before a human listens. */
  review: boolean;
  /** Which file reached the provider. */
  source: "client_wav" | "original" | null;
  provider: string | null;
  model: string | null;
  /** Audio seconds reported by the provider that answered. */
  seconds: number;
  /** Machine code of the failure (provider error code, invalid_output, too_large, no_speech_unconfirmed…). */
  reason: string | null;
  /** What the decision rests on (client_wav_silent, container_no_audio_stream, probe:silent, gemini:…:empty…). */
  evidence: string[];
  answers: ProviderAnswer[];
  dropped: FilterResult["dropped"];
  wav: { valid: boolean; seconds: number; peak_db: number; active_ratio: number } | null;
  /** SHA-256 of the audio bytes the server read (never the browser's word), so a later version can reuse this work. */
  audio_sha256: string | null;
  /** Persist a transcripts row (a transcript, or an assessed «no speech»). Unassessed states store nothing. */
  store: boolean;
}

export interface TranscriptionInput {
  audioPath: string | null;
  filePath: string | null;
  probe: AudioProbe | null;
  /** Clip duration from the upload (seconds), to notice a truncated browser extraction. */
  duration: number | null;
  engine: AnalysisEngine;
  ledger: Ledger;
  /** Storage download; null when the object is missing or unreadable. */
  download: (path: string) => Promise<Blob | null>;
  log?: (event: string, data: Record<string, unknown>) => void;
  /**
   * An accepted transcript of exactly these audio bytes, made earlier for the same advertisement; null when there is
   * none. Called with the hash of the bytes this run read from storage.
   */
  reuse?: (audioSha256: string) => Promise<ReusableTranscript | null>;
}

export interface ReusableTranscript { segments: TranscriptSegment[]; provider: string; model: string; seconds: number }

/** Changes when the transcription instruction or schema changes: transcripts made with another one are not reused. */
export const TRANSCRIPTION_VERSION = "t1-2026-11";

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

/** Above every provider's limit (OpenAI 25 MB; Gemini inline 8 MiB). */
export const MAX_TRANSCRIPTION_BYTES = 25 * 1024 * 1024;

const words = (segs: { text: string }[]) => segs.reduce((n, s) => n + s.text.trim().split(/\s+/).filter(Boolean).length, 0);
const toSegment = ({ start, end, text, uncertain }: ScoredSegment): TranscriptSegment => ({ start, end, text, ...(uncertain ? { uncertain } : {}) });

/** A provider error that means "this input cannot be read", as opposed to an outage. */
export const mediaRejected = (e: unknown) =>
  e instanceof SchemaError || (e instanceof ProviderError && (e.info?.code === "bad_request" || e.info?.code === "unsupported_capability"));

function failureCode(e: unknown): string {
  if (e instanceof SchemaError) return "invalid_output";
  if (e instanceof ProviderError) return e.info?.code ?? (e.status === 413 ? "too_large" : "unknown");
  return "unknown";
}

function base(partial: Partial<TranscriptionOutcome> & Pick<TranscriptionOutcome, "status">): TranscriptionOutcome {
  return {
    assessed: ASSESSED.has(partial.status), audioMode: null, segments: [], review: false, source: null, provider: null, model: null,
    seconds: 0, reason: null, evidence: [], answers: [], dropped: [], wav: null, audio_sha256: null, store: false, ...partial,
  };
}

/** Runs the stage. Throws only for programming errors; every media or provider failure is a state. */
export async function runTranscription(input: TranscriptionInput): Promise<TranscriptionOutcome> {
  const log = input.log ?? (() => {});
  const evidence: string[] = [];
  if (input.probe) evidence.push(`probe:${input.probe.has_audio ? input.probe.verdict : "no_audio"}`);

  // Test engine: nothing is sent anywhere, so nothing is known about speech (it is NOT «no speech»).
  if (input.engine.name === "test") return base({ status: "not_performed_test_mode", reason: TEST_MODE_NO_TRANSCRIPTION, evidence });

  // ---- 1. The browser's WAV, checked by the server --------------------------------------------------------------
  let wavInfo: WavInfo | null = null;
  let wavBlob: Blob | null = null;
  let wavUsable = false;
  let wavSilent = false;
  if (input.audioPath) {
    wavBlob = await input.download(input.audioPath);
    if (!wavBlob || !wavBlob.size) evidence.push("client_wav_missing");
    else {
      wavInfo = inspectWav(new Uint8Array(await wavBlob.arrayBuffer()));
      if (!wavInfo.valid) evidence.push("client_wav_invalid");
      else if (wavInfo.peakDb < SILENT_PEAK_DB) { wavSilent = true; evidence.push("client_wav_silent"); }
      else if (input.duration && input.duration > 2 && wavInfo.seconds < input.duration * 0.5) evidence.push("client_wav_truncated");
      else wavUsable = true;
    }
  } else if (input.filePath) evidence.push(input.probe?.has_audio === false ? "browser_reported_no_audio" : "browser_extraction_failed");
  const wavSummary = wavInfo ? { valid: wavInfo.valid, seconds: Math.round(wavInfo.seconds * 10) / 10, peak_db: wavInfo.peakDb, active_ratio: wavInfo.activeRatio } : null;

  // ---- 2. The original container when the WAV cannot be used (or to double-check a silent WAV) -------------------
  const original = async (): Promise<{ blob: Blob; name: string } | TranscriptionOutcome> => {
    if (!input.filePath) return base({ status: input.audioPath ? "audio_missing" : "extraction_failed", reason: "no_media_file", evidence, wav: wavSummary });
    const blob = await input.download(input.filePath);
    if (!blob || !blob.size) {
      evidence.push("original_missing");
      return base({ status: "audio_missing", reason: "media_not_in_storage", evidence, wav: wavSummary });
    }
    const name = input.filePath.split("/").pop() ?? "original.mp4";
    const typed = withType(blob, mediaTypeOf(blob.type, name));
    const hasAudio = containerHasAudio(new Uint8Array(await typed.arrayBuffer()));
    if (hasAudio === false) {
      evidence.push("container_no_audio_stream");
      return base({ status: "no_audio_track", audioMode: "no_audio", evidence, wav: wavSummary, store: true });
    }
    evidence.push(hasAudio ? "container_audio_stream" : "container_unrecognised");
    return { blob: typed, name };
  };

  let source: TranscriptionOutcome["source"] = null;
  let audio: Blob | null = null;
  let fileName = "audio.wav";
  if (wavUsable && wavBlob) {
    source = "client_wav";
    audio = withType(wavBlob, "audio/wav");
  } else {
    const o = await original();
    if ("status" in o) {
      // A truncated (but audible) browser track is still better than nothing.
      if (wavBlob && wavInfo?.valid && !wavSilent && o.status !== "no_audio_track") {
        source = "client_wav";
        audio = withType(wavBlob, "audio/wav");
      } else return o;
    } else {
      source = "original";
      audio = o.blob;
      fileName = o.name;
    }
  }
  const audioSha = hex(await crypto.subtle.digest("SHA-256", await audio.arrayBuffer()));
  const known = await input.reuse?.(audioSha).catch(() => null);
  if (known?.segments.length) {
    evidence.push("same_audio_as_earlier_version");
    return base({
      status: "completed", audioMode: "speech", segments: known.segments, source, provider: known.provider, model: known.model,
      reason: "reused_same_audio", evidence, wav: wavSummary, audio_sha256: audioSha, store: true,
    });
  }
  if (audio.size > MAX_TRANSCRIPTION_BYTES) return base({ status: "provider_failed", reason: "too_large", source, evidence, wav: wavSummary });

  // ---- 3. Transcription with verification --------------------------------------------------------------------
  const assessmentEvidence = { probe: input.probe, serverSilent: wavSilent };
  const verify = (r: TranscriptionResult) => {
    const v = assessTranscript(r.scored, assessmentEvidence).verdict;
    return v === "speech" || v === "empty_consistent" ? null : v;
  };
  let result: TranscriptionResult;
  try {
    result = await input.engine.transcribe(audio, fileName, input.ledger, { verify });
  } catch (e) {
    if (e instanceof Error && e.message === TEST_MODE_NO_TRANSCRIPTION) return base({ status: "not_performed_test_mode", reason: TEST_MODE_NO_TRANSCRIPTION, evidence });
    // No provider could read the browser's WAV: try the original container once before giving up.
    if (source === "client_wav" && e instanceof ProviderError && mediaRejected(e) && input.filePath) {
      evidence.push(`client_wav_rejected:${failureCode(e)}`);
      const o = await original();
      // No usable original either: the providers' refusal of the WAV is the failure to report (or no audio stream).
      if ("status" in o) return o.status === "no_audio_track" ? o : base({ status: "provider_failed", reason: failureCode(e), source, evidence, wav: wavSummary });
      source = "original";
      try {
        result = await input.engine.transcribe(o.blob, o.name, input.ledger, { verify });
      } catch (e2) {
        if (!(e2 instanceof ProviderError || e2 instanceof SchemaError)) throw e2;
        log("transcription_failed", { reason: failureCode(e2), source });
        return base({ status: "provider_failed", reason: failureCode(e2), source, evidence, wav: wavSummary });
      }
    } else {
      if (!(e instanceof ProviderError || e instanceof SchemaError)) throw e;
      log("transcription_failed", { reason: failureCode(e), source });
      return base({ status: "provider_failed", reason: failureCode(e), source, evidence, wav: wavSummary });
    }
  }

  // ---- 4. Decision ---------------------------------------------------------------------------------------------
  const answers: ProviderAnswer[] = [
    ...(result.refused ?? []).map((r) => ({ provider: r.provider, model: r.model, segments: r.scored.length, words: words(r.scored), refused: r.refused_reason ?? "refused" })),
    ...(result.refused_reason ? [] : [{ provider: result.provider, model: result.model, segments: result.scored.length, words: words(result.scored), refused: null }]),
  ];
  const common = { source, provider: result.provider, model: result.model, seconds: result.seconds, answers, wav: wavSummary, audio_sha256: source === "client_wav" ? audioSha : null };
  const a = assessTranscript(result.scored, assessmentEvidence);
  const noAudioHint = input.probe?.has_audio === false && source === "original";

  if (!result.refused_reason && a.verdict === "speech") {
    // Words the filter kept, plus (partial) low-confidence words, kept but marked uncertain: never confirmed evidence.
    const partial = words(a.lowConfidence) >= 2;
    const segments = [...a.kept.map(toSegment), ...(partial ? a.lowConfidence.map((s) => ({ ...toSegment(s), uncertain: true })) : [])]
      .sort((x, y) => x.start - y.start);
    const review = partial || result.requires_human_review || segments.some((s) => s.uncertain);
    return base({
      ...common, status: partial ? "partial" : review ? "requires_review" : "completed", audioMode: "speech", segments, review,
      evidence, dropped: a.dropped, store: true,
    });
  }
  if (!result.refused_reason && a.verdict === "empty_consistent") {
    evidence.push(`${result.provider}:${result.model}:empty`);
    return base({ ...common, status: noAudioHint ? "no_audio_track" : "no_speech", audioMode: noAudioHint ? "no_audio" : "music_no_speech", evidence, dropped: a.dropped, store: true });
  }

  // Every provider's answer was refused: decide from all of them.
  const refused = result.refused ?? [result];
  const low = refused.map((r) => assessTranscript(r.scored, assessmentEvidence)).filter((x) => x.verdict === "low_confidence");
  if (low.length) {
    // Speech was heard but never reliably: keep the best attempt's words, all uncertain, for a human to confirm.
    const best = low.reduce((x, y) => (words(y.lowConfidence) > words(x.lowConfidence) ? y : x));
    return base({
      ...common, status: "requires_review", audioMode: "speech", review: true, reason: "low_confidence",
      segments: best.lowConfidence.map((s) => ({ ...toSegment(s), uncertain: true })), evidence, dropped: best.dropped, store: true,
    });
  }
  const models = [...new Set(refused.map((r) => `${r.provider}:${r.model}`))];
  for (const m of models) evidence.push(`${m}:empty`);
  if (models.length >= 2) {
    // Two independent models heard nothing in audio the server actually received: reliable evidence.
    return base({ ...common, status: noAudioHint ? "no_audio_track" : "no_speech", audioMode: noAudioHint ? "no_audio" : "music_no_speech", evidence, reason: "confirmed_by_models", store: true });
  }
  // One model heard nothing while nothing else says the track is speech-free: not proof of silence.
  return base({ ...common, status: "requires_review", assessed: false, reason: "no_speech_unconfirmed", evidence });
}
