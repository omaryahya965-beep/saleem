# Round 4: faster advertisement checks

**A video check is about half as long as before in the benchmark, and in real AI tests it finds the same violations.**

| From «start» to the visible report ¹ | Before | After | |
|---|---|---|---|
| Video 15 s | 30.9 s | **16.2 s** | −48% |
| Video 30 s, 1080p | 50.6 s | **23.2 s** | −54% |
| The same on a slow connection | 73.1 s | **38.0 s** | −48% |

¹ Real application code in a real browser, **simulated AI answer times and network**. Server figures for text and images: about
−48% too ([comparison](AI_PERFORMANCE_COMPARISON.md)). The saving is outside the AI. When the AI itself is slow (28–70 s for a
text on 2026-12-25), the same seconds saved are a smaller share.

| Real AI, 64 checks of 12 synthetic ads | Live release | Round 4 |
|---|---|---|
| Expected violations found | 33 of 34 | **34 of 34** |
| False alarms | 8 of 288 | 11 of 288 (within chance) |
| Time outside the AI, video | 1.3 s | 0.6 s |

Cost: $0.74 of the approved $5 ([details](REAL_AI_RESULTS.md)).

## What was slow

About half of the wait was not the AI: the original video had to be uploaded before anything started, the function worked
far from the database, and most steps waited for each other without needing to.

## What changed

- The analysis starts as soon as its pictures and sound are stored; the original follows. The report still appears only
  when the original is stored.
- The file is prepared while the form is filled in. Pictures, rules and context load side by side.
- The function runs beside the database.
- Repeated pictures are sent once; an unchanged recording is not transcribed twice for a new caption.
- A hanging AI request is given up after 45 s when another try or another provider is available (real case: 8 of 93 requests
  to the fallback model never answered).
- The page shows the real stages and what it really knows ([details](PROCESSING_UI_REPORT.md)).
- Reliability: a cancelled or replaced worker can no longer overwrite a result.
- **An interrupted upload continues.** The original is sent in parts and kept in the browser until it is stored. After a closed
  tab it goes on when SALEEM is opened again in that browser, without a new AI request.
- Opening the sign-in page wakes the sign-in services, whose first request after a quiet period takes about a second
  longer: that wait now happens while the visitor is still reading. No regular traffic.

## Accuracy

For text, images and camera video, the complete requests to the AI are byte for byte the same as in the live release. Model,
instructions, rules and thresholds are unchanged ([details](AI_ACCURACY_REPORT.md)).

## Tests

All project checks and the reliability cases pass. The branch was reviewed independently, the last fixes included
([details](REGRESSION_RESULTS.md)).

## Decisions for the owner

| # | Decision | Recommendation |
|---|---|---|
| 1 | Is the production Gemini key on a paid plan? The key used for the tests is on the free tier: 20 requests a day for the main model | check first in Google AI Studio |
| 2 | Compact AI answer | stays off until it is compared on the main model |
| 3 | Price doubling on 2027-01-01, end of `whisper-1` on 2027-02-26, end of the fallback model on 2027-05-07 | [prepared](PROVIDER_COMPATIBILITY.md), choose in January |

## The other reports

[Architecture](AI_ARCHITECTURE.md) · [Dependencies](PROCESSING_DEPENDENCIES.md) · [Before](AI_PERFORMANCE_BEFORE.md) ·
[After](AI_PERFORMANCE_AFTER.md) · [Transcription](TRANSCRIPTION_REPORT.md) · [Video](VIDEO_ANALYSIS_REPORT.md) ·
[Rules](RULE_MATCHING_REPORT.md) · [Real AI](REAL_AI_RESULTS.md) · [Cost](AI_COST_ANALYSIS.md) ·
[Providers](PROVIDER_COMPATIBILITY.md) · [Remaining bottlenecks](REMAINING_BOTTLENECKS.md) ·
[Progress](PROGRESS.md)
