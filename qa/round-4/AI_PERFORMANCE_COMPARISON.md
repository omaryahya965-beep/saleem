# Before and after

**Simulated** AI and network, real application code (real AI answers: [REAL_AI_RESULTS.md](REAL_AI_RESULTS.md)); before = `ddbe56a`, after = this branch.

| From «start» to the visible report | Before | After | Change |
|---|---|---|---|
| Video 15 s, 720p | 30.9 s | 16.2 s | **−48%** |
| Video 30 s, 1080p | 50.6 s | 23.2 s | **−54%** |
| Video 30 s, 1080p, slow connection (3 Mbit/s) | 73.1 s | 38.0 s | **−48%** |

| Server part only | Before | After | Change |
|---|---|---|---|
| Text | 12.7 s | 6.6 s | −48% |
| Image | 13.4 s | 6.8 s | −49% |
| Video 15 s / 30 s / 60 s | 23.9 / 32.7 / 47.1 s | 12.5 / 17.6 / 23.9 s | −48 / −46 / −49% |

The result is the same in every case: status, 3 findings, 234 rule rows, complete coverage.

## Where the saving comes from

| Change | Effect |
|---|---|
| The function runs beside the database (the browser asks for the Sydney region) | largest server saving: 37–130 requests no longer cross the world |
| The analysis starts before the original video is uploaded | largest saving for the person; with the next line 13 s for the 30 s clip, 33 s on the slow connection |
| The file is prepared while the form is filled in | about 2–4 s; nothing when «start» is pressed at once |
| Frames, rules and context load side by side, during the transcription | 0.2–1.7 s beside the database, 2–10 s far from it |
| Repeated pictures sent once | up to 21 % fewer input tokens on graphic clips; none on camera clips |
| The page notices the finished report sooner | about 0.3 s on average |

## Read these figures with care

- A real call can be much faster or slower than the simulated one, so real percentages will differ. On 2026-12-25 the main
  model needed about 30 s for a text; the same seconds saved are then a smaller share. In seconds, the
  saving outside the AI does not depend on the AI.
- The simulated image answer (6.4 s) is far below the one recorded real call (25.2 s). With such an answer the saving is
  still about 6–7 s, but only about 20 %.
- A visitor near Sydney, or with a fast upload, gains less.
- The whole journey was measured in a browser for video only. Text and image have server figures.
