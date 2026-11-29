# VIDEO stream notes (owner's urgent transcription bug, 2026-11-29)

Brief: `docs/transformation/VIDEO_BUG_BRIEF.md`. Previous attempt crashed before committing; this file is the
crash-safe log. Update after every step.

## Findings (verified against the isolated stack, 2026-11-29)

Latest owner videos on iso (`35e89189…`, `95e9b937…`, `4a1a0dc1…`, `bf179716…`, all `original.mp4`, ~15 s):

- Browser extraction WORKED: `audio.wav` uploaded (483 468 B for 15.2 s = 16 kHz mono PCM16, correct size),
  `audio_probe` = `{has_audio: true, verdict: speech_likely, speech_score: 0.9}`.
- `transcripts.provider = test:deterministic-test`, 0 segments; `analysis_runs.audio_mode = music_no_speech`,
  `asr_provider = test`.
- => Root cause #1 (what the owner saw): the iso stack runs `SALEEM_TEST_PROVIDER=deterministic`; its `transcribe()`
  returns an empty transcript with no network call, and `runPipeline` turned "empty" into `music_no_speech`,
  which the report renders as «لا يوجد كلام في المقطع». The audio was never transcribed.
- Root cause #2 (persistence): the stored `test:…` row with 0 segments is reused on every later run as
  `music_no_speech` regardless of provider, so even after switching to real AI the clip stays "no speech".

- Other real-AI weaknesses confirmed in code: (a) the browser probe (client-produced, forgeable) could skip
  transcription (`shouldTranscribe` on verdict silent); (b) an empty provider answer, or strict filtering dropping
  everything, became `music_no_speech` with no second opinion; (c) a stored empty row was reused forever;
  (d) octet-stream/empty storage types made the original container unreadable to every provider; (e) Gemini's API
  names QuickTime `video/mov` (we sent `video/quicktime`). Browser upload ordering is fine: every asset (WAV
  included) is uploaded before the submission row is inserted and analysis triggered (no race).

## Decisions

- D-V1: transcription states live in `analysis_runs.step_outputs.transcription` (jsonb): no migration needed.
  `audio_mode` keeps its 3 values (null when speech was not established). `transcription_failed` stays for
  older readers and means "speech not established".
- D-V2: «no speech» needs reliable evidence: server-measured silence of the WAV, the browser probe agreeing
  (silent/no_speech_likely), or two different models returning nothing. One model's empty answer alone →
  `requires_review` (not assessed).
- D-V3: test mode never transcribes and never says «no speech»: state `not_performed_test_mode`; for videos the
  speech-dependent rules become unable_to_verify (coverage partial). Non-video test-mode model rules keep the
  deterministic engine's «passed» (QA flows depend on it); the report shows a test-mode banner instead.
- D-V4: speech not established on a video → model-evaluated and content/deterministic-check rules (not
  document/workflow) are `unable_to_verify` / `coverage:partial` (existing label); «missing» findings become
  warnings with review_reason `speech_not_assessed` (explanation note appended, no new i18n key needed).
- D-V5: the browser WAV is checked server-side (RIFF header, duration ≥ 50 % of the clip, peak > -60 dBFS);
  missing/invalid/silent/truncated → the original container is used (audio stream sniffed: MP4/MOV hdlr
  `soun`, WebM `A_*` codec ids). A container without an audio stream → `no_audio_track` without a call.

## Done

- 7839253 notes; 86658a8 backend fix (transcription stage, chain verify, analyze, evaluate, gemini mov);
  6f77617 regression tests (backend/tests/video-transcription.test.ts, 29 tests) — related backend files 217/217.
- Note: `_shared/types.ts` got one union member (`speech_not_assessed` review reason).

- bfab9d2 + 0a7c582 frontend: `features/reports/transcription.ts` (state view model, legacy inference: old
  test-engine runs → «not performed (test mode)»), `TranscriptStatusNote` + rewritten `TranscriptPanel`
  (open when a transcript exists, RTL list, LTR timestamps that seek, unclear segments marked, state text when
  empty), test-mode banner in `ReportView`, i18n `flow.transcript.*` (ar/en), `lib/extract.ts` decode timeouts.
  Frontend tsc clean; 8 related files / 48 tests pass (new `src/test/transcript-states.test.tsx`, 14 tests).
- 463ec65 `backend/eval/make-video-fixtures.mjs`: fixtures in `D:\saleem-shots\video\fixtures` (manifest.json):
  app's own extraction in Chromium: clear-speech WAV 414 764 B speech_likely; saudi-dialect 687 404 B
  speech_likely; music-only 443 564 B no_speech_likely; no-audio: no WAV, probe has_audio=false; silent 192 044 B
  verdict silent; truncated webm decoded 3.3 s; garbage: no WAV, probe null; saudi.mp4 (H.264/AAC via
  MediaRecorder) 382 328 B speech_likely. Derived WAVs: speech-music, two-speakers, quiet-speech (-32 dB,
  probe p95 -43.6 dB, still speech_likely).
- live-verify.ts: cumulative prior spend (results/live/*.json, conservative) counts against the US$5 cap;
  V01–V13 video cases through `runTranscription` (dry run wired OK).

- Owner's stored videos inspected server-side, no AI (`e2e-video-iso.mjs --inspect`): 35e89189 WAV valid
  15.1 s, peak -7.6 dBFS, MP4 has an audio stream; 4a1a0dc1 WAV 76.1 s, peak -7.6 dBFS, audio stream. Extraction
  was fine; the audio was simply never transcribed (test engine).
- Live V-cases (harness, results/live/live-verify-2026-11-29T19-29-26-387Z.json + …19-30-21-527Z.json):
  V01–V11 + V12/V13 verified (V08 deterministic). Gemini 3.6 Flash was overloaded / out of quota all evening;
  Gemini 3.1 Flash-Lite (alternative) answered every Gemini case; Whisper fallback (V10) and Whisper on MP4
  (V13) OK; Gemini read the QuickTime container as video/mov (V12). Spend $0.00654 + $0.00215.
- Iso E2E real AI (839af7e5, slimming-tea-ar.webm uploaded through /new): Gemini 3.6 overloaded → Flash-Lite
  timed out → Whisper transcribed (3 timed segments, transcripts row `openai:whisper-1`); report: panel open,
  RTL, 3 lines, seek to 8.2 s works, no «no speech»; COM-01 on the spoken claim at 8.2 s; coverage complete;
  run cost $0.03179 (recorded in results/live/external-iso-e2e-2026-11-29T19-38Z.json).
- Iso stack restored to test mode (keys blank, SALEEM_TEST_PROVIDER=deterministic); :3200 → 200. Test-mode
  E2E (herbal clip): state not_performed_test_mode, coverage partial, status review, report shows the test-mode
  banner + note, never «no speech», cost 0.
- Full suites: backend 29 files / 400 passed (31 skipped); frontend 46 files / 264 passed; deno check all
  functions clean; frontend tsc clean.
- Cumulative live spend: $0.1730 (before) + $0.00869 (harness) + $0.03179 (iso E2E) = $0.2135 of $5.

## Open items / limitations

- Gemini inline limit 8 MiB: a MOV over 8 MiB whose audio the browser cannot decode has no reader (Whisper does
  not take QuickTime) → `provider_failed`, honestly reported. Files API upload would close this.
- The browser WAV/probe are uploader-produced; the server now checks them, but a forged loud WAV with different
  speech than the video is still trusted (cross-check against the original would double the transcription cost).
- Coverage chip label for every unassessed state is the existing «تعذّر تفريغ الكلام»; the precise state is in
  the transcript note. Coordinator may add `report2.*` labels if wanted.
- Non-video test-mode runs still show the deterministic engine's «passed» model rules, under the test-mode banner.
- QA e2e expectations: videos in test mode are now `review` (coverage partial), not `ready`.
