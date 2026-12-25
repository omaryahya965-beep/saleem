# Real AI results (2026-12-25)

**Round 4 finds the same violations as the live release. The AI itself is not faster: the time Round 4 saves lies outside
the AI.** Estimated cost of everything: **$0.74 of the approved $5** (131 requests, list prices).

12 synthetic advertisements with known answers (6 texts, 2 images, 4 clips of 14–40 s with synthetic Saudi speech), real
Gemini, real function code, isolated local database. The live release and Round 4 ran at the same time. No customer
advertisement, no demo account.

## Accuracy

| | Live release | Round 4 |
|---|---|---|
| Checks | 32 | 32 |
| Finished, complete coverage | 32 | 32 |
| Expected violations found | 33 of 34 | **34 of 34** |
| False alarms (rules that should have passed) | 8 of 288 | 11 of 288 |
| Facts understood from speech (prices, phone, places, times) | 59 of 64 | 58 of 64 |
| Hidden claim visible for 1.3 s | found 6 of 6 | found 6 of 6 |

- The differences are within chance: the same clip gives different false alarms from one run to the next, in both versions.
- All 19 false alarms came from the **fallback** model (Gemini 3.1 Flash-Lite), none from the main model. 17 ask for a
  licence number or a contract that the advertiser had already declared.
- Repeated pictures left out: 8 extra runs of the two clips concerned. Same violations found, 14–30 % fewer input tokens.
- Transcription is the same request in both versions. Prices, phone number and street names were right; what counts as
  missed is mostly English words written in Arabic letters («فريش سي فود»).

## Time, server part only, real AI

| | Live release | Round 4 | |
|---|---|---|---|
| Text, main model | 31.7 s (28–70) | 29.9 s (4–48) | the AI's own variation |
| Text, fallback model | 5.8 s | 6.4 s | the same |
| Video, fallback model | 15.4 s (5–107) | 11.1 s (7–105) | mostly chance |
| Outside the AI, video | 1.3 s | **0.6 s** | database next door |

Medians; in brackets the range. Here the function sits beside the database for both versions, so the large savings of
Round 4 (function in the right region, start before the upload is finished) do not show. They are in
[AI_PERFORMANCE_COMPARISON.md](AI_PERFORMANCE_COMPARISON.md), measured with simulated answers. **Do not add up or compare the
two tables.**

## What the real provider showed

1. **The main model was slow and often refused.** 28–70 s for a text; two of the first four requests were answered with
   «overloaded».
2. **The key used here is on Google's free tier: 20 requests a day for the main model.** They ran out, so most checks used
   the fallback model, in both versions alike. Whether production uses a paid project has to be checked by the owner.
3. **8 of 93 requests to the fallback model never answered.** The live release waits 90 s for each. Round 4 now stops after
   45 s and asks again; it happened twice during the last runs, and both checks finished after 57 and 59 s instead of more
   than 100 s.

## Compact answer format: stays off

It could not be tested on the main model (daily limit used up). The rule was: no switch without sufficient evidence.

## Not covered

Real voices, real background noise, PDF, several speakers, clips longer than 40 s, and the main model on video.
