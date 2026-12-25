# Regression results (final files, 2026-12-25)

| Check | Result |
|---|---|
| Lint | 0 errors (48 warnings about fast refresh, one new of the same kind) |
| Types: website / functions | pass / pass |
| Website tests | 362 pass |
| Backend tests | 417 pass, 32 skipped (they need a live stack) |
| Database tests (isolated) | 320 pass |
| End-to-end, Arabic, English and phone | 66 pass |
| Production build | pass, 16 of 16 public pages |
| Rule cases with known answers | 36 of 36, no false alarm |
| Older finance evaluation (not in the gate) | fails, as on the live release; see [AI_ACCURACY_REPORT.md](AI_ACCURACY_REPORT.md) |

One earlier test was changed on purpose: a running check is asked about every second instead of every 1.5 s.

## Reliability, real function code and simulated provider

| Case | Result |
|---|---|
| Original never came, tried again later | closed with the reason before any AI request; nothing counted |
| While a check waits for its file | no finding can be read; the money already spent is noted |
| Three simultaneous starts | one analysis |
| Starting a finished check again | nothing happens, nothing is paid |
| Cancelled during transcription | no analysis request, stays cancelled |
| Cancelled during analysis | never shown as finished, no findings |
| Cancelled and tried again while the old worker still runs | the old worker stops; the report is not touched |
| The same during transcription, the old call ending in an error | report, transcript and findings are not touched |
| Cancelled, then the provider answers with an error | closed as cancelled, nothing stays reserved |
| Original arrives late | the report waits, then appears |
| Original takes longer than the server waits | the check pauses, no «failed» message; continues without a second payment |
| Tab closed in the middle of the upload, SALEEM opened again (browser) | the check waits; only the missing part is sent; report appears, no new AI request |
| Fallback model does not answer | asked again after 45 s |
| Original refused by storage, sent again from the page (browser) | report appears, no new AI request |
| New caption, same recording | transcript reused, analysis repeated |
| Same recording in another advertisement | transcribed again |
| First model overloaded | the next one answers |
| Transcription hangs | given up after 45 s, the next one answers |
| Worker lost during the analysis | taken over after 45 s, transcript kept |

## Independent review

A separate reviewer compared the branch with the live release: no way found to publish a report without its original, to show
one user's data to another, or to start two workers. Everything rated important was fixed and tested, and the last fixes were
reviewed again without a new defect.

**Accepted and documented**

- An upload that finishes exactly while the 24-hour clean-up runs can leave a file that is not deleted by the next clean-up.
- A check resumed after more than 30 minutes gets a new reservation: it can meet the plan's limit, and a manual sum of
  `est_cost_usd` must count only the latest row per check.
- Signing out during an upload stops it for good (the file is deleted from the browser).
- A check that is cancelled or abandoned while it waits for its file keeps its reservation for up to about 45 minutes; the
  existing clean-up then releases it, with its real cost.
- Very faint text on an unchanged picture; see [REMAINING_BOTTLENECKS.md](REMAINING_BOTTLENECKS.md).
- The hosted time limit was not verified for the worst case.
