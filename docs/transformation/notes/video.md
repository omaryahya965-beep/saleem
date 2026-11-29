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

## Next

1. Frontend: report transcript states + test-mode banner (ReportView/MediaPanel), i18n flow module (ar/en),
   uncertain segments marked, RTL, timestamps seek. Upload: set contentType by extension for originals.
2. Live verification harness extension (budget: US$4.82 left), fixtures, iso real-AI run, restore test mode.
