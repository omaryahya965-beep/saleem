# AI cost

Prices used by the application: Gemini Flash $0.75 per million input tokens and $3.75 per million output tokens.
**Google doubles both on 2027-01-01.**

| Advertisement (simulated token counts) | Before | After | From 2027-01-01 |
|---|---|---|---|
| Text | $0.0057 | $0.0057 | $0.0114 |
| Image | $0.0066 | $0.0066 | $0.0132 |
| Video 15 s, graphics | $0.0161 | $0.0136 | $0.0273 |
| Video 30 s, camera | $0.0339 | $0.0339 | $0.0677 |
| Video 60 s, camera | $0.0611 | $0.0611 | $0.1222 |

## What saves money now

- Repeated pictures are sent once (−15 % on the 15 s graphics clip).
- A new caption on the same recording does not pay for the transcription again.
- A double click, a refresh, leaving the page, a late original or a lost worker never causes a second paid request for a
  finished stage (tested).

Plans, quotas, demo limits and the way checks are counted are unchanged. A check that waits for its file keeps its one
reservation and is counted once.

## Prepared, not switched on: the compact answer

About half the output tokens: 1,018 → 482 for a text ad, $0.0057 → $0.0038, and about 2.5 s less per check (simulated).
See [RULE_MATCHING_REPORT.md](RULE_MATCHING_REPORT.md).

## Real cost (12 synthetic ads, list prices)

| | Live release | Round 4 |
|---|---|---|
| Text, main model | $0.0071 | $0.0062 |
| Image | $0.0020–0.0077 | $0.0021–0.0084 |
| Video 14–40 s, fallback model | $0.0090 | $0.0085 |

No real difference except on clips of still graphics (14–30 % fewer input tokens). The whole benchmark cost about $0.74 of the
approved $5; $4.26 was not used ([real results](REAL_AI_RESULTS.md)).
