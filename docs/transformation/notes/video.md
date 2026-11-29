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

## Decisions

(see below as they are made)

## Done

## Next
