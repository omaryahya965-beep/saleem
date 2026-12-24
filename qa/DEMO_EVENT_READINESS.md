# Demo accounts at an event with shared Wi-Fi

**Recommendation: for the event only, set `DEMO_RATE_PER_HOUR=300` and raise Auth's verification limit to 100 per
5 minutes. Set both back afterwards. Keep the default of 20 at all other times.** No setting was changed.

Everyone behind one Wi-Fi shares one internet address, so to the server a full room looks like one visitor.

## The limits a visitor can meet

| Limit | Default | Counted per | What the visitor sees |
|---|---:|---|---|
| `DEMO_RATE_PER_HOUR` | 20 sign-ins an hour | Network | "Too many attempts from this device" |
| Supabase Auth, `rate_limit_verify` | 30 every 5 minutes | Network | The same message (before this round: "try again") |
| `DEMO_MAX_PERSONAL_SESSIONS` | 200 active individual demos, 2 hours each | Whole site | The same message |
| **`DEMO_AI_DAILY_LIMIT`** | **40 AI jobs in 24 hours** | **All demo visitors together** | AI checks refused; everything else works |

The current production values are not known to this review, except where the code's default applies. An earlier audit
noted 500 for `DEMO_RATE_PER_HOUR` in one environment. Look before changing.

## Sizing

One sign-in per role tried; a repeat after a collision also counts.

> visitors in the busiest hour × 2 roles × 1.25 = sign-ins an hour

| Visitors an hour | Sign-ins | `DEMO_RATE_PER_HOUR` | `rate_limit_verify` per 5 min | `DEMO_MAX_PERSONAL_SESSIONS` |
|---:|---:|---:|---:|---:|
| 8 | 20 | 20 (default) | 30 (default) | 200 |
| 40 | 100 | 120 | 30 | 200 |
| 100 | 250 | **300** | **100** (people arrive in groups) | 200 |
| 250 | 625 | 700 | 200 | 600 |

## Before the event

1. Set the secret `DEMO_RATE_PER_HOUR` (Edge Functions, Secrets). No deployment is needed.
2. Raise "Token verifications" in Supabase under Authentication, Rate Limits.
3. Decide on `DEMO_AI_DAILY_LIMIT`. **This is the limit most likely to disappoint a room**: 40 jobs is less than one
   check each for 50 people. Raising it costs money at the AI provider, so set a number you are willing to pay for.
   Otherwise show the ready-made reports, which use no AI.
4. Sign in ten times from the venue's network the day before.
5. Have a phone hotspot ready: another network has its own count.
6. Visitors who choose *different* roles never disturb each other. Many people choosing the *same* role in the same
   second are served one after another.

## Why not switch the limit off

It is what stops one script from creating thousands of accounts and using up the AI allowance. 300 an hour is enough
for a full room and still a limit. Changing the setting back takes a minute.

Source: [Supabase Auth rate limits](https://supabase.com/docs/guides/auth/rate-limits).
