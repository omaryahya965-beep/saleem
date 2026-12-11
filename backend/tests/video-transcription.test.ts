// VIDEO bug (owner, 2026-11-29): a video with clearly spoken Arabic was reported as «لا يوجد كلام في المقطع».
// Regression tests for every failure mode of the transcription stage (_shared/pipeline/transcription.ts) and its
// effect on the rule engine. Every provider is mocked: no request leaves the machine.
import { describe, expect, it, vi } from "vitest";
import type { GenerateContentResponse } from "@google/genai";
import { ProviderChain } from "../supabase/functions/_shared/providers/chain.ts";
import { CircuitBreaker } from "../supabase/functions/_shared/providers/breaker.ts";
import { GeminiAdapter, geminiMediaType } from "../supabase/functions/_shared/providers/gemini.ts";
import { OpenAITranscriber } from "../supabase/functions/_shared/providers/openai.ts";
import { ChainAnalysisEngine } from "../supabase/functions/_shared/providers/analysis.ts";
import { DeterministicEngine, TEST_MODE_NO_TRANSCRIPTION } from "../supabase/functions/_shared/providers/deterministic.ts";
import { Ledger } from "../supabase/functions/_shared/providers/ledger.ts";
import { runTranscription, type TranscriptionInput } from "../supabase/functions/_shared/pipeline/transcription.ts";
import { containerHasAudio, inspectWav, mediaTypeOf } from "../supabase/functions/_shared/media/audio.ts";
import { assessTranscript, shouldTranscribe, type AudioProbe } from "../supabase/functions/_shared/rules/speech.ts";
import { evaluate } from "../supabase/functions/_shared/pipeline/evaluate.ts";
import { buildContext, extractTexts } from "../supabase/functions/_shared/pipeline/context.ts";
import type { ModelOutputV2 } from "../supabase/functions/_shared/pipeline/schema-v2.ts";
import type { RuleRow, SubmissionData } from "../supabase/functions/_shared/types.ts";

// ---------- media fixtures ----------
/** PCM16 mono WAV: a voiced-like tone burst pattern (amplitude) or digital silence (amplitude 0). */
function wav(seconds: number, amplitude: number, rate = 16_000): Uint8Array {
  const n = Math.round(seconds * rate);
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const w = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); w(8, "WAVE"); w(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const syllable = Math.floor((i / rate) * 4) % 2 === 0 ? 1 : 0.05; // 4 Hz on/off, like syllables and pauses
    v.setInt16(44 + i * 2, Math.round(amplitude * syllable * Math.sin((2 * Math.PI * 180 * i) / rate) * 32767), true);
  }
  return new Uint8Array(buf);
}
/** Minimal MP4/MOV bytes: ftyp + moov with one hdlr per track (vide, soun). */
function mp4(handlers: string[], brand = "isom"): Uint8Array {
  const box = (type: string, body: number[]) => { const size = 8 + body.length; return [size >>> 24, (size >> 16) & 255, (size >> 8) & 255, size & 255, ...[...type].map((c) => c.charCodeAt(0)), ...body]; };
  const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
  const hdlrs = handlers.flatMap((h) => box("hdlr", [0, 0, 0, 0, 0, 0, 0, 0, ...ascii(h), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]));
  return new Uint8Array([...box("ftyp", [...ascii(brand), 0, 0, 2, 0]), ...box("moov", hdlrs), ...box("mdat", new Array(64).fill(7))]);
}
const SPEECH_WAV = wav(6, 0.3);
const SILENT_WAV = wav(6, 0);
const MP4_AV = mp4(["vide", "soun"]);
const MP4_VIDEO_ONLY = mp4(["vide"]);

// ---------- providers ----------
const fresh = () => ({ sleep: async () => {}, breaker: new CircuitBreaker() });
const gOk = (text: string): GenerateContentResponse =>
  ({ candidates: [{ finishReason: "STOP", content: { parts: [{ text }] } }], usageMetadata: { promptTokenCount: 400, candidatesTokenCount: 60 } }) as unknown as GenerateContentResponse;
const ARABIC = JSON.stringify({
  requires_human_review: false,
  segments: [
    { start: 0, end: 2.4, text: "إعلان مدفوع بالتعاون مع متجر نخلة", uncertain: false },
    { start: 2.4, end: 5.8, text: "هذا الشاي يعالج السكري نهائياً", uncertain: false },
  ],
});
const EMPTY = JSON.stringify({ requires_human_review: false, segments: [] });
const gemini = (model: string, answer: () => Promise<GenerateContentResponse>) => {
  const fn = vi.fn(async (_req: unknown) => answer());
  return { adapter: new GeminiAdapter("test-key", model, { generate: fn as never }), fn };
};
const whisperJson = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
const whisper = (body: unknown | (() => Response)) => {
  const fn = vi.fn(async () => (typeof body === "function" ? (body as () => Response)() : whisperJson(body)));
  return { adapter: new OpenAITranscriber("sk-test-key-1234567890", "whisper-1", { fetch: fn as never }), fn };
};
const WHISPER_ARABIC = {
  text: "إعلان مدفوع", duration: 6,
  segments: [{ start: 0, end: 3, text: "إعلان مدفوع بالتعاون مع متجر نخلة", avg_logprob: -0.2, no_speech_prob: 0.02, compression_ratio: 1.3 },
    { start: 3, end: 6, text: "هذا الشاي يعالج السكري نهائياً", avg_logprob: -0.25, no_speech_prob: 0.03, compression_ratio: 1.2 }],
};
const engineOf = (...links: { adapter: GeminiAdapter | OpenAITranscriber }[]) => new ChainAnalysisEngine(new ProviderChain(links.map((l) => l.adapter), fresh()));

const SPEECH_PROBE: AudioProbe = { has_audio: true, verdict: "speech_likely", speech_score: 0.9 };
const store = (files: Record<string, { bytes: Uint8Array; type: string }>) =>
  vi.fn(async (path: string) => (files[path] ? new Blob([files[path]!.bytes], { type: files[path]!.type }) : null));
const input = (over: Partial<TranscriptionInput> & Pick<TranscriptionInput, "engine" | "download">): TranscriptionInput => ({
  audioPath: "u/s/audio.wav", filePath: "u/s/original.mp4", probe: SPEECH_PROBE, duration: 6, ledger: new Ledger(), ...over,
});

describe("transcription stage: valid speech", () => {
  it("a video with spoken Arabic yields a real transcript with segment timestamps (browser WAV, Gemini primary)", async () => {
    const g = gemini("gemini-3.8-flash", async () => gOk(ARABIC));
    const out = await runTranscription(input({ engine: engineOf(g), download: store({ "u/s/audio.wav": { bytes: SPEECH_WAV, type: "audio/wav" } }) }));
    expect(out).toMatchObject({ status: "completed", assessed: true, audioMode: "speech", source: "client_wav", provider: "gemini", model: "gemini-3.8-flash", store: true });
    expect(out.segments).toEqual([
      { start: 0, end: 2.4, text: "إعلان مدفوع بالتعاون مع متجر نخلة" },
      { start: 2.4, end: 5.8, text: "هذا الشاي يعالج السكري نهائياً" },
    ]);
    // The real audio reached the provider, as WAV.
    const sent = (g.fn.mock.calls[0]![0] as { contents: { parts: { inlineData?: { mimeType: string; data: string } }[] }[] }).contents[0]!.parts.find((p) => p.inlineData)!;
    expect(sent.inlineData!.mimeType).toBe("audio/wav");
    expect(Buffer.from(sent.inlineData!.data, "base64").length).toBe(SPEECH_WAV.length);
    expect(out.wav).toMatchObject({ valid: true, seconds: 6 });
  });

  it("uncertain words are kept, marked, and send the clip to review (never confirmed evidence)", async () => {
    const g = gemini("gemini-3.8-flash", async () => gOk(JSON.stringify({ requires_human_review: true, segments: [{ start: 0, end: 3, text: "خصم خمسين بالمية", uncertain: true }] })));
    const out = await runTranscription(input({ engine: engineOf(g), download: store({ "u/s/audio.wav": { bytes: SPEECH_WAV, type: "audio/wav" } }) }));
    expect(out).toMatchObject({ status: "requires_review", assessed: true, review: true });
    expect(out.segments[0]).toMatchObject({ uncertain: true });
  });
});

describe("transcription stage: no false «no speech»", () => {
  it("test mode (deterministic engine): «not performed», never «no speech», nothing stored", async () => {
    const download = store({ "u/s/audio.wav": { bytes: SPEECH_WAV, type: "audio/wav" } });
    const out = await runTranscription(input({ engine: new DeterministicEngine(), download }));
    expect(out).toMatchObject({ status: "not_performed_test_mode", assessed: false, audioMode: null, store: false, segments: [] });
    expect(download).not.toHaveBeenCalled();
    await expect(new DeterministicEngine().transcribe(new Blob([SPEECH_WAV]), "a.wav")).rejects.toThrow(TEST_MODE_NO_TRANSCRIPTION);
  });

  it("empty provider response while the probe heard speech → refused, OpenAI Whisper asked, its transcript used", async () => {
    const g = gemini("gemini-3.8-flash", async () => gOk(EMPTY));
    const w = whisper(WHISPER_ARABIC);
    const ledger = new Ledger();
    const out = await runTranscription(input({ engine: engineOf(g, w), ledger, download: store({ "u/s/audio.wav": { bytes: SPEECH_WAV, type: "audio/wav" } }) }));
    expect(out).toMatchObject({ status: "completed", provider: "openai", model: "whisper-1", audioMode: "speech" });
    expect(out.answers).toEqual([
      { provider: "gemini", model: "gemini-3.8-flash", segments: 0, words: 0, refused: "empty_suspicious" },
      { provider: "openai", model: "whisper-1", segments: 2, words: 11, refused: null },
    ]);
    // Usage accounting: the refused Gemini answer was billed and is counted; Whisper minutes too.
    expect(ledger.trace.map((t) => [t.model, t.ok, t.failure])).toEqual([["gemini-3.8-flash", false, "empty_suspicious"], ["whisper-1", true, null]]);
    expect(ledger.tokens().input).toBe(400);
    expect(ledger.cost(() => undefined)).toBeGreaterThan(0);
  });

  it("Gemini primary empty → Gemini alternative transcribes (bounded: each link asked once)", async () => {
    const g1 = gemini("gemini-3.8-flash", async () => gOk(EMPTY));
    const g2 = gemini("gemini-3.1-flash-lite", async () => gOk(ARABIC));
    const w = whisper(WHISPER_ARABIC);
    const out = await runTranscription(input({ engine: engineOf(g1, g2, w), download: store({ "u/s/audio.wav": { bytes: SPEECH_WAV, type: "audio/wav" } }) }));
    expect(out).toMatchObject({ status: "completed", model: "gemini-3.1-flash-lite" });
    expect(g1.fn).toHaveBeenCalledTimes(1);
    expect(w.fn).not.toHaveBeenCalled();
  });

  it("one model hears nothing and nothing confirms it → requires review, speech NOT assessed, nothing stored", async () => {
    const g = gemini("gemini-3.8-flash", async () => gOk(EMPTY));
    const out = await runTranscription(input({ engine: engineOf(g), download: store({ "u/s/audio.wav": { bytes: SPEECH_WAV, type: "audio/wav" } }) }));
    expect(out).toMatchObject({ status: "requires_review", assessed: false, reason: "no_speech_unconfirmed", store: false, audioMode: null });
  });

  it("two independent models agree there is no speech → «no speech» (reliable evidence)", async () => {
    const g = gemini("gemini-3.8-flash", async () => gOk(EMPTY));
    const w = whisper({ text: "", duration: 6, segments: [] });
    const out = await runTranscription(input({ engine: engineOf(g, w), download: store({ "u/s/audio.wav": { bytes: SPEECH_WAV, type: "audio/wav" } }) }));
    expect(out).toMatchObject({ status: "no_speech", assessed: true, audioMode: "music_no_speech", reason: "confirmed_by_models", store: true });
    expect(out.evidence).toEqual(expect.arrayContaining(["gemini:gemini-3.8-flash:empty", "openai:whisper-1:empty"]));
  });

  it("speech over a music bed: the probe guessed «no speech» and Gemini heard nothing → Whisper is asked and its words are kept (2026-12-11)", async () => {
    const g = gemini("gemini-3.8-flash", async () => gOk(EMPTY));
    const w = whisper(WHISPER_ARABIC);
    const out = await runTranscription(input({ probe: { has_audio: true, verdict: "no_speech_likely", speech_score: 0.1 }, engine: engineOf(g, w), download: store({ "u/s/audio.wav": { bytes: SPEECH_WAV, type: "audio/wav" } }) }));
    expect(w.fn).toHaveBeenCalledTimes(1);
    expect(out).toMatchObject({ assessed: true, audioMode: "speech", provider: "openai" });
    expect(out.status).not.toBe("no_speech");
    expect(out.segments.length).toBeGreaterThan(0);
  });

  it("music only: the probe guessed «no speech» → «no speech» only once a second model agrees", async () => {
    const g = gemini("gemini-3.8-flash", async () => gOk(EMPTY));
    const w = whisper({ text: "", duration: 6, segments: [] });
    const out = await runTranscription(input({ probe: { has_audio: true, verdict: "no_speech_likely", speech_score: 0.1 }, engine: engineOf(g, w), download: store({ "u/s/audio.wav": { bytes: SPEECH_WAV, type: "audio/wav" } }) }));
    expect(w.fn).toHaveBeenCalledTimes(1);
    expect(out).toMatchObject({ status: "no_speech", assessed: true, reason: "confirmed_by_models" });
  });

  it("strict filtering never turns real words into «no speech»: low-confidence words are kept as uncertain for review", async () => {
    const low = { text: "x", duration: 6, segments: [{ start: 0, end: 3, text: "عرض خاص على الشاي اليوم", avg_logprob: -1.3, no_speech_prob: 0.5, compression_ratio: 1.1 }] };
    const out = await runTranscription(input({ probe: { has_audio: true, verdict: "no_speech_likely", speech_score: 0.2 }, engine: engineOf(whisper(low)), download: store({ "u/s/audio.wav": { bytes: SPEECH_WAV, type: "audio/wav" } }) }));
    expect(out).toMatchObject({ status: "requires_review", assessed: true, review: true, audioMode: "speech", reason: "low_confidence" });
    expect(out.segments).toEqual([{ start: 0, end: 3, text: "عرض خاص على الشاي اليوم", uncertain: true }]);
  });

  it("the browser probe can no longer skip transcription of an existing audio file", () => {
    expect(shouldTranscribe({ has_audio: true, verdict: "silent" }, true)).toBe(true);
    expect(shouldTranscribe({ has_audio: false, verdict: "silent" }, true)).toBe(true);
    expect(shouldTranscribe(null, false)).toBe(false);
    expect(assessTranscript([], { probe: SPEECH_PROBE }).verdict).toBe("empty_suspicious");
    expect(assessTranscript([], { probe: null }).verdict).toBe("empty_suspicious");
    expect(assessTranscript([], { serverSilent: true }).verdict).toBe("empty_consistent");
  });
});

describe("transcription stage: extraction and storage failures", () => {
  it("browser extraction failed (no WAV): the original MP4 container is sent to a provider that reads it", async () => {
    const g = gemini("gemini-3.8-flash", async () => gOk(ARABIC));
    const out = await runTranscription(input({ audioPath: null, probe: null, engine: engineOf(g), download: store({ "u/s/original.mp4": { bytes: MP4_AV, type: "video/mp4" } }) }));
    expect(out).toMatchObject({ status: "completed", source: "original" });
    expect(out.evidence).toEqual(expect.arrayContaining(["browser_extraction_failed", "container_audio_stream"]));
  });

  it("WAV upload missing from storage → falls back to the original file instead of «no speech»", async () => {
    const w = whisper(WHISPER_ARABIC);
    const out = await runTranscription(input({ engine: engineOf(w), download: store({ "u/s/original.mp4": { bytes: MP4_AV, type: "video/mp4" } }) }));
    expect(out).toMatchObject({ status: "completed", source: "original", provider: "openai" });
    expect(out.evidence).toContain("client_wav_missing");
  });

  it("no audio file and no original in storage → «audio missing», no provider call, speech not assessed", async () => {
    const g = gemini("gemini-3.8-flash", async () => gOk(ARABIC));
    const out = await runTranscription(input({ engine: engineOf(g), download: store({}) }));
    expect(out).toMatchObject({ status: "audio_missing", assessed: false, store: false });
    expect(g.fn).not.toHaveBeenCalled();
  });

  it("a corrupted WAV (bad header) is not trusted: the original container is transcribed instead", async () => {
    const g = gemini("gemini-3.8-flash", async () => gOk(ARABIC));
    const bad = new Uint8Array(4000).fill(1);
    const out = await runTranscription(input({ engine: engineOf(g), download: store({ "u/s/audio.wav": { bytes: bad, type: "audio/wav" }, "u/s/original.mp4": { bytes: MP4_AV, type: "video/mp4" } }) }));
    expect(out).toMatchObject({ status: "completed", source: "original" });
    expect(out.evidence).toContain("client_wav_invalid");
  });

  it("a silent browser WAV (measured on the server) is double-checked against the original container", async () => {
    const g = gemini("gemini-3.8-flash", async () => gOk(ARABIC));
    const out = await runTranscription(input({ engine: engineOf(g), download: store({ "u/s/audio.wav": { bytes: SILENT_WAV, type: "audio/wav" }, "u/s/original.mp4": { bytes: MP4_AV, type: "video/mp4" } }) }));
    // The browser decoded zeros (or the WAV was forged): the speech in the original is still found.
    expect(out).toMatchObject({ status: "completed", source: "original" });
    expect(out.wav).toMatchObject({ valid: true, peak_db: -120 });
  });

  it("silent video: silent WAV and an empty answer on the original → «no speech» with the server's evidence", async () => {
    const g = gemini("gemini-3.8-flash", async () => gOk(EMPTY));
    const out = await runTranscription(input({ engine: engineOf(g), download: store({ "u/s/audio.wav": { bytes: SILENT_WAV, type: "audio/wav" }, "u/s/original.mp4": { bytes: MP4_AV, type: "video/mp4" } }) }));
    expect(out).toMatchObject({ status: "no_speech", assessed: true });
    expect(out.evidence).toEqual(expect.arrayContaining(["client_wav_silent", "gemini:gemini-3.8-flash:empty"]));
  });

  it("video without an audio track → «no audio track» from the container itself, no provider call", async () => {
    const g = gemini("gemini-3.8-flash", async () => gOk(ARABIC));
    const out = await runTranscription(input({ audioPath: null, probe: { has_audio: false, verdict: "silent", speech_score: 0 }, engine: engineOf(g), download: store({ "u/s/original.mp4": { bytes: MP4_VIDEO_ONLY, type: "video/mp4" } }) }));
    expect(out).toMatchObject({ status: "no_audio_track", assessed: true, audioMode: "no_audio", store: true });
    expect(g.fn).not.toHaveBeenCalled();
  });

  it("the browser said «no audio» but the container has an audio stream → transcribed anyway", async () => {
    const g = gemini("gemini-3.8-flash", async () => gOk(ARABIC));
    const out = await runTranscription(input({ audioPath: null, probe: { has_audio: false, verdict: "silent", speech_score: 0 }, engine: engineOf(g), download: store({ "u/s/original.mp4": { bytes: MP4_AV, type: "video/mp4" } }) }));
    expect(out).toMatchObject({ status: "completed", source: "original" });
  });

  it("MOV: Gemini receives video/mov; Whisper (no QuickTime support) is not asked; storage octet-stream is typed by extension", async () => {
    const g = gemini("gemini-3.8-flash", async () => gOk(ARABIC));
    const w = whisper(WHISPER_ARABIC);
    const out = await runTranscription(input({ audioPath: null, probe: null, filePath: "u/s/original.mov", engine: engineOf(g, w), download: store({ "u/s/original.mov": { bytes: mp4(["vide", "soun"], "qt  "), type: "application/octet-stream" } }) }));
    expect(out).toMatchObject({ status: "completed", source: "original" });
    const part = (g.fn.mock.calls[0]![0] as { contents: { parts: { inlineData?: { mimeType: string } }[] }[] }).contents[0]!.parts.find((p) => p.inlineData)!;
    expect(part.inlineData!.mimeType).toBe("video/mov");
    expect(geminiMediaType("video/quicktime")).toBe("video/mov");
    expect(w.fn).not.toHaveBeenCalled();
  });
});

describe("transcription stage: provider failures", () => {
  it("invalid transcript (bad JSON / bad segments) on Gemini → Whisper fallback", async () => {
    const g = gemini("gemini-3.8-flash", async () => gOk('{"segments":[{"start":5,"end":2,"text":"x","uncertain":false}],"requires_human_review":false}'));
    const out = await runTranscription(input({ engine: engineOf(g, whisper(WHISPER_ARABIC)), download: store({ "u/s/audio.wav": { bytes: SPEECH_WAV, type: "audio/wav" } }) }));
    expect(out).toMatchObject({ status: "completed", provider: "openai" });
  });

  it("invalid answers everywhere → «provider failed» (invalid_output), never «no speech»", async () => {
    const g = gemini("gemini-3.8-flash", async () => gOk("not json"));
    const w = whisper(() => new Response("<html>", { status: 200 }));
    const out = await runTranscription(input({ engine: engineOf(g, w), download: store({ "u/s/audio.wav": { bytes: SPEECH_WAV, type: "audio/wav" } }) }));
    expect(out).toMatchObject({ status: "provider_failed", assessed: false, reason: "invalid_output", store: false, audioMode: null });
  });

  it("Gemini outage → OpenAI Whisper fallback transcribes (injected failure)", async () => {
    const g = gemini("gemini-3.8-flash", async () => { throw Object.assign(new Error("UNAVAILABLE"), { status: 503 }); });
    const out = await runTranscription(input({ engine: engineOf(g, whisper(WHISPER_ARABIC)), download: store({ "u/s/audio.wav": { bytes: SPEECH_WAV, type: "audio/wav" } }) }));
    expect(out).toMatchObject({ status: "completed", provider: "openai", model: "whisper-1" });
  });

  it("every provider down → «provider failed» with the provider's code; speech not assessed", async () => {
    const down = async () => { throw Object.assign(new Error("UNAVAILABLE"), { status: 503 }); };
    const w = whisper(() => new Response(JSON.stringify({ error: { message: "server error", type: "server_error" } }), { status: 500 }));
    const out = await runTranscription(input({ engine: engineOf(gemini("gemini-3.8-flash", down), w), download: store({ "u/s/audio.wav": { bytes: SPEECH_WAV, type: "audio/wav" } }) }));
    expect(out).toMatchObject({ status: "provider_failed", assessed: false });
    expect(out.reason).toMatch(/provider_down|overloaded|unknown/);
  });
});

describe("server-side media checks", () => {
  it("container audio-stream detection: MP4/MOV hdlr soun, WebM codec ids, unknown → null", () => {
    expect(containerHasAudio(MP4_AV)).toBe(true);
    expect(containerHasAudio(MP4_VIDEO_ONLY)).toBe(false);
    const webm = (codec: string | null) => new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0x16, 0x54, 0xae, 0x6b, ...(codec ? [...codec].map((c) => c.charCodeAt(0)) : [0x56, 0x5f, 0x56, 0x50, 0x38])]);
    expect(containerHasAudio(webm("A_OPUS"))).toBe(true);
    expect(containerHasAudio(webm(null))).toBe(false);
    expect(containerHasAudio(new Uint8Array(100).fill(3))).toBeNull();
  });

  it("WAV inspection: integrity, duration, loudness", () => {
    expect(inspectWav(SPEECH_WAV)).toMatchObject({ valid: true, sampleRate: 16000, channels: 1, seconds: 6 });
    expect(inspectWav(SPEECH_WAV).peakDb).toBeGreaterThan(-20);
    expect(inspectWav(SILENT_WAV)).toMatchObject({ valid: true, peakDb: -120 });
    expect(inspectWav(new Uint8Array(10)).valid).toBe(false);
    expect(inspectWav(SPEECH_WAV.slice(0, 44)).valid).toBe(false); // header, no samples
  });

  it("media type from storage or the file name", () => {
    expect(mediaTypeOf("application/octet-stream", "x/original.mov")).toBe("video/quicktime");
    expect(mediaTypeOf("", "x/original.webm")).toBe("video/webm");
    expect(mediaTypeOf("text/plain;charset=UTF-8", "x/original.mp4")).toBe("video/mp4");
    expect(mediaTypeOf("audio/x-wav", "x/audio.wav")).toBe("audio/wav");
    expect(mediaTypeOf("video/mp4", "x/original.bin")).toBe("video/mp4");
  });
});

describe("rule engine: unassessed speech is never compliant", () => {
  const mk = (code: string, extra: Partial<RuleRow> = {}): RuleRow => ({
    id: `id-${code}`, code, category: "commerce", pack: "sa-x", regulatory_source_id: "sa:X", source_status: "unknown", article_ref: "م1",
    title_ar: code, title_en: code, summary_ar: `فحص ${code}`, summary_en: null, check_kind: "llm", deterministic_check: null,
    finding_type_on_fail: "potential_risk", default_severity: "violation", applicability: {}, content_triggers: [], llm_instructions: "",
    review_state: "active", check_mode: null, evidence_policy_ar: "x", applicability_ar: "عام", rule_version: "v", ...extra,
  });
  const sub = {
    id: "s1", is_demo: false, kind: "video", caption: "شاي أعشاب", text_content: null, platform: "tiktok", product_category: "food",
    is_paid_ad: true, has_written_contract: true, ai_used: false, mawthooq_license_no: "MW-1", status: "analyzing", progress: 0, current_step: "llm",
  } as unknown as SubmissionData;
  const ctx = buildContext({ submission: sub, promotion: null, product: null, orgSettings: null, packs: [{ code: "sa-x", default_sectors: [], enabled_by_default: true, always_enabled: true }], orgPacks: [] });
  const run = (transcriptionFailed: boolean, segments: { start: number; end: number; text: string }[] = []) =>
    evaluate({
      ctx, rules: [mk("C1"), mk("MAW-01", { check_kind: "deterministic", category: "creator" }), mk("COM-01", { check_kind: "deterministic" })], texts: extractTexts(sub, segments, []),
      legacy: { submission: sub, segments, onScreen: [], audioMode: transcriptionFailed ? null : segments.length ? "speech" : "music_no_speech" },
      model: { schema_version: 2, classification: { is_advertisement: "yes", language: "ar", detected_product_type: null }, signals: [], ocr: [], findings: [],
        rule_results: [{ rule_code: "C1", outcome: "passed", reason: "" }] } as unknown as ModelOutputV2,
      modelStatus: "ok", media: { transcriptionFailed, framesTotal: 3, framesAnalyzed: 3, batchesFailed: 0 },
    });

  it("transcription not established → a model «passed» is «unable to verify», coverage partial, never «ready»", () => {
    const r = run(true);
    expect(r.ruleChecks.find((c) => c.rule_code === "C1")).toMatchObject({ outcome: "unable_to_verify", reason: "coverage:partial" });
    expect(r.coverage).toMatchObject({ status: "partial" });
    expect(r.coverage.items.find((i) => i.modality === "audio")).toMatchObject({ state: "transcription_failed" });
    expect(r.overallStatus).not.toBe("ready");
  });

  it("a «missing disclosure» on a clip whose speech was not heard is a warning for review, not a violation", () => {
    const r = run(true);
    const maw = r.findings.find((f) => f.rule_code === "MAW-01");
    expect(maw).toMatchObject({ severity: "warning", review_reason: "speech_not_assessed" });
    expect(maw!.explanation_ar).toContain("لم يُفرَّغ كلام المقطع");
  });

  it("with a real transcript, spoken claims and the spoken disclosure feed the engine with their timestamps", () => {
    const r = run(false, [{ start: 0, end: 2.4, text: "إعلان مدفوع بالتعاون مع متجر نخلة" }, { start: 2.4, end: 5.8, text: "هذا الشاي يعالج السكري نهائياً" }]);
    expect(r.findings.find((f) => f.rule_code === "MAW-01")).toBeUndefined(); // the spoken «إعلان» in the first 5 s counts
    expect(r.ruleChecks.find((c) => c.rule_code === "C1")).toMatchObject({ outcome: "passed" });
    expect(r.coverage.items.find((i) => i.modality === "audio")).toMatchObject({ state: "speech" });
    // The spoken health claim is evaluated and tied to its transcript segment.
    const spoken = r.findings.filter((f) => f.evidence.modality === "speech");
    expect(spoken.map((f) => [f.rule_code, f.evidence.t_start])).toContainEqual(["COM-01", 2.4]);
  });
});
