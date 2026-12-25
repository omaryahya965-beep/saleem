# Performance before Round 4 (release `ddbe56a`)

Three kinds of figures, never mixed: **real** (recorded calls to the providers), **local** (measured on this computer) and
**simulated** (real application code, simulated AI answer times and network; see `backend/bench/README.md`).

## Real provider calls, recorded 2026-11-29

| Work | Time | Cost |
|---|---|---|
| Text advertisement, analysis | 7.2 s | $0.008 |
| Image, analysis | 25.2 s (one call) | $0.009 |
| Video of about 20 s, transcription and analysis | about 18.5 s | $0.011 |
| Transcription, usual | 3.3–10.6 s | included |
| Transcription, two outliers | 59.9 s and 94.5 s | |

Real times vary from call to call far more than any figure below.

## The whole journey (simulated: 10 Mbit/s upload, 330 ms to Sydney, 8 s in the form)

| Clip | «Start» to visible report | of which: until the analysis starts | AI answers |
|---|---|---|---|
| 15 s, 720p | 30.9 s | 4.5 s | 11.8 s |
| 30 s, 1080p | 50.6 s | 16.6 s | 16.6 s |
| 30 s, 1080p, at 3 Mbit/s | 73.1 s | 39.0 s | 16.6 s |

## The server part (simulated, function 250 ms away from the database, as for a visitor in Saudi Arabia)

| Advertisement | Total | AI answers | Everything else | Requests to database and storage |
|---|---|---|---|---|
| Text | 12.7 s | 6.2 s | 6.5 s | 37 |
| Image | 13.4 s | 6.4 s | 7.0 s | 42 |
| Video 15 s | 23.9 s | 12.3 s | 11.6 s | 67 |
| Video 30 s | 32.7 s | 17.1 s | 15.6 s | 88 |
| Video 60 s | 47.1 s | 23.2 s | 23.9 s | 130 |

## Critical path

file prepared after «start» → original uploaded → transcription → frames fetched one by one → analysis → saving step by
step over a long distance → report. **About half of the wait was not the AI.**

## Not measured

Durations in production. Reading them needs one read-only query of the hosted database, which waits for the owner's yes.
