# Production read-only verification (2026-11-29, coordinator)

All commands were read-only. Nothing was pushed, deployed, migrated or changed.

## GitHub

- Remote `origin`: `omaryahya965-beep/saleem`. Default branch: `master`. Last push: 2026-11-24T16:19:29Z.
- `master` = `41cb316` (the base of `feat/prototype-transformation`). The transformation branch is local only.

## Vercel (`npx vercel ls`)

- Project `saleem` (`https://saleem-app.vercel.app`).
- Latest production deployment: 5 days old (≈ 2026-11-24, matching the `master` push). The previous audit matched the
  live chunk graph to a `master` build.

## Supabase (project `oxspzxtxvtwswdjqfful`, production)

`npx supabase migration list --linked --workdir backend`:

- Applied on production: 48 migrations, `20261013000000` … `20261120110000`.
- **Not applied — 12 from `master`:** `20261121100000`, `20261121110000`, `20261121120000`, `20261121130000`,
  `20261121140000`, `20261121150000`, `20261121170000`, `20261121180000`, `20261122100000`, `20261122110000`,
  `20261124090000`, `20261124100000`.
- **Not applied — 6 from this branch:** `20261129100000` … `20261129150000`.
- Plus any new migrations of the final polish (`20261130*`).

Consequence: the live frontend (`master`) already calls objects from the 12 missing `master` migrations (AI Studio,
personal workspaces, …). Those production features are probably broken today, independent of this branch.

`npx supabase functions list`: 11 functions ACTIVE — analyze (v17), diagnostics (v5), cleanup-media (v7), api (v2),
fix, review-notify, ask, account (v5), internal-rules-draft, webhooks-deliver, demo-login. **`studio` is not
deployed.** Last update ≈ 2026-11-24.

`npx supabase secrets list` (names only):
`DEMO_MODE DEMO_RATE_PER_HOUR GEMINI_API_KEY GEMINI_FALLBACK_MODEL GEMINI_MODEL LLM_MODEL LLM_PROVIDER
LLM_REASONING_EFFORT OPENAI_API_KEY TRANSCRIPTION_MODEL TRANSCRIPTION_PROVIDER VIDEO_PROVIDER` + Supabase defaults.

Missing for this branch:

- **`DEMO_IP_SALT`**: required on hosted since D236. Without it the hosted demo login fails.
- `APP_URL`; optional `OPENAI_MODEL`, `OPENAI_TRANSCRIPTION_MODEL`, `AI_PROVIDER_CHAIN`, `DEMO_AI_DAILY_LIMIT`,
  `ANALYZE_RATE_LIMIT_PER_HOUR`, `AI_HOURLY_LIMIT`.
- Legacy names no longer read by the code (`LLM_MODEL`, `LLM_PROVIDER`, `LLM_REASONING_EFFORT`,
  `TRANSCRIPTION_MODEL`, `TRANSCRIPTION_PROVIDER`, `VIDEO_PROVIDER`): harmless, remove after cut-over.
- `OPENAI_API_KEY` exists on production with an unknown value. The owner's new key was added locally only.
