# How an advertisement check works (architecture)

State described: `ddbe56a` (production) unless marked **new**. The code is the source: `frontend/src/lib/api/data.ts`,
`frontend/src/lib/extract.ts`, `backend/supabase/functions/analyze/index.ts` and `_shared/`.

## Providers and models

| Work | First choice | If it fails | Notes |
|---|---|---|---|
| Speech to text | Google Gemini (`GEMINI_MODEL`) | Gemini fallback model, then OpenAI `whisper-1` | the audio track only, sent inline |
| Reading frames, on-screen text, meaning, rules | Google Gemini | Gemini fallback model, then OpenAI | one request with frames, transcript, caption and rules |
| Deterministic rule checks | SALEEM's own code | none needed | no provider, a few milliseconds |

The exact production model is a server setting. Round 4 changes neither provider nor model.
`whisper-1` is announced to shut down on 2027-02-26: the last fallback needs a decision before then.

## Requests per check

| Kind | AI requests | What is sent |
|---|---|---|
| Text | 1 | caption, text, applicable rules |
| Image | 1 | one picture of at most 768 px, caption, rules |
| PDF | 1 | up to 30 page pictures, rules (more than one request only above 12 MB) |
| Video with sound | 2 | audio track; then up to 62 frames, transcript, caption, rules |

The video file itself is never sent to a provider when the browser could prepare it. The original is opened by the server
only when the browser's audio track is missing, silent, truncated or refused.

## The journey

1. **Browser**: file hash, one frame per second (at most 60, plus first and last), 16 kHz audio track, speech probe.
2. **Upload** to private storage (Sydney): frames, audio, poster, original (at most 25 MB, 90 s).
3. **`analyze` function**: identity, ownership, allowance (`ai_reserve`), atomic claim, run row, answer 202. The work
   continues in the background, so closing the page does not stop it. A heartbeat every 15 s lets another request take
   over a dead worker after 45 s.
4. **Transcription** and, beside it, the rules, context and frame list.
5. **Analysis request**, answer validated against a strict schema; every quote is checked against the material.
6. **Rule engine**: deterministic checks, facts, claims library, merge, coverage.
7. **Save**: findings, one row per rule, blurred evidence frames, compliance log, run, then «done».
8. **Page**: asks for the status, then loads the report.

Finished steps are stored on the run (`step_outputs`), so a retry continues after the last finished step and does not pay
twice. The allowance is reserved once per version.

## Where the time went (before)

See [AI_PERFORMANCE_BEFORE.md](AI_PERFORMANCE_BEFORE.md). In short: the AI answers are about half. The other half was
work done one item at a time over a long distance: the function runs near the visitor while the database and storage are
in Sydney, so 40 to 125 requests each crossed the world, the frames one by one.
