# AI stream notes

**Status: done** (2026-11-29). The AI stream agent started the work; the coordinator finished it sequentially after
the agent runs were stopped.

## What changed

**Provider architecture:** `backend/supabase/functions/_shared/providers/`

| File | Role |
|---|---|
| `types.ts` | One request contract (`GenerateRequest`: system, text/media parts, JSON schema, parse, tokens, thinking, deadline, attempts) and one response contract (`GenerateResult`: data, provider, model, usage, attempts, fallback, trace) |
| `chain.ts` | `ProviderChain`: Gemini primary → Gemini fallback model → OpenAI → typed failure. Failover by `failoverAction` (`errors.ts`), bounded attempts (default 6), deadline (120 s; transcription 182 s), rounds with backoff (3/8/15 s + jitter), one corrective re-prompt after schema-invalid output, safety refusals final. |
| `breaker.ts` | Per-isolate circuit breaker: 3 consecutive transient failures trip a link for 60 s; key/access failures for 10 min |
| `gemini.ts` | `GeminiAdapter` (SDK `@google/genai@3.3.0`, its retry disabled; safety finish reasons → `safety_blocked`) |
| `openai.ts` | `OpenAIAdapter` (Responses API, strict JSON schema, images as data URLs, refusal/content filter → `safety_blocked`) and `OpenAITranscriber` (`/audio/transcriptions`, verbose_json segments) |
| `analysis.ts` | `ChainAnalysisEngine`: frames loaded once, duplicates merged, packed into ≤ 12 MB batches; a batch that stays invalid or is refused is marked failed (coverage partial) |
| `ledger.ts` | Every attempt of a job, with tokens/cost/trace (serialisable; resumed jobs keep counting) |
| `transcript.ts`, `media.ts`, `prompt.ts`, `deterministic.ts` (test engine), `index.ts` (env → chain, `providerConfig` without secrets) |

**Call sites on the chain:**

- analyze: analysis, transcription, `try_rule`;
- ask, fix, studio, internal-rules-draft;
- diagnostics: per-provider config and a free models.get probe.

The four raw `fetch` Gemini clients are gone.

**Metering (C1):** `_shared/usage.ts`, `reserve()` / `settle()` around every user-visible job.

- Refusals map to `code:demo_quota | code:quota_exceeded | code:rate_limited | code:plan_feature_missing | code:usage_unavailable`.
- Fails closed when the RPC errors, except in `SALEEM_TEST_PROVIDER=deterministic` mode.
- A resume reuses the reservation (same `ref`). A job whose providers all failed settles as `failed` (provider cost
  recorded, allowance not charged). No provider work → `released`.

**Security (C5):**

- `_shared/media/paths.ts`: analyze refuses storage paths not under `<user_id>/<submission_id>/` before any
  service-role download.
- diagnostics: platform totals for platform admins only; org admins see their own org; bounded queries.

**Evidence (C2):** `pipeline/grounding.ts`.

- Each model quote is checked against caption, post text, transcript segments, OCR and PDF text. Arabic
  normalisation, punctuation, ة/ه and one-letter prefixes are tolerated; ≥ 80 % word overlap is accepted for quotes of
  3+ words.
- Timestamps are checked against the media duration and the matching segment/frame (±1.5 s).
- Visual findings must point at an attached frame (`model_visual`).
- Unverified → warning + `needs_human_review`.

**Rule outcomes:**

- An omitted rule → `not_evaluated`. Failed without a finding → `needs_human_review`.
- Transcription uncertainty → `needs_human_review` (`coverage:speech_uncertain`). Uncertain segments are never
  confirmed evidence.
- Default-warning (subjective) rules are capped at warning.

**Citation integrity:** `pipeline/citations.ts` removes article references in model free text that are not the
cited rule's own `article_ref`, and flags anything left.

**Advisory tier (C3):** `rules/status.ts` (`effectiveStatus`, mirrors SQL and frontend). Advisory rules are
evaluated, but their findings are `advisory = true`, at most a warning, never a `confirmed_mismatch` violation.

**Arabic negation:** `rules/deterministic.ts`.

- «غير مدفوع» and «بدون إعلان» are not disclosures.
- «لا يعالج» and «غير مضمونة» are not claims.
- «معدل» in a rate is not an AI disclosure.

## Provider chain behaviour

| Failure | Action | Example |
|---|---|---|
| bad_request, safety_blocked | **stop**, never sent to another provider | unreadable media; Gemini SAFETY finish; OpenAI refusal/content filter |
| missing_key, invalid_key, no_access | skip every model of that provider | Gemini 401 / API_KEY_INVALID → OpenAI |
| insufficient_quota, model_not_found, unsupported_capability | skip this model | daily quota on the primary → Gemini fallback model at once |
| rate_limited (per minute), overloaded (503), provider_down (5xx, timeout, network) | next link at once; retried in a later round after backoff | 503 on both Gemini models → OpenAI |
| schema-invalid answer | one corrective re-prompt on the same model, then the next link | — |
| everything failed | typed `ProviderError` (never a fabricated result) | — |

OpenAI fallback limits:

- OpenAI never receives a raw video or audio container for analysis. It gets the extracted JPEG frames plus the
  transcript text.
- Transcription fallback uses Whisper (`OPENAI_TRANSCRIPTION_MODEL`, must return segment timestamps).
- Gemini alone reads the original video container when the browser could not extract a WAV.
- An inline audio part in a generation request (`audio/*`) is not accepted by the OpenAI link
  (`unsupported_capability`).

## Environment (names only; see `backend/supabase/functions/.env.example`)

| Group | Names |
|---|---|
| Provider chain | `AI_PROVIDER_CHAIN` |
| Gemini | `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL`, `GEMINI_THINKING_LEVEL` |
| OpenAI | `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_TRANSCRIPTION_MODEL` |
| Limits | `ANALYZE_RATE_LIMIT_PER_HOUR`, `AI_HOURLY_LIMIT`, `DEMO_AI_DAILY_LIMIT` |
| Pricing | `PRICE_<MODEL>` |
| Test only | `SALEEM_TEST_PROVIDER` |

**Model IDs.** The OpenAI defaults (`gpt-6.1-sol`, `whisper-1`) are the ones already documented with verified
prices in `pipeline/cost.ts` (checked 2026-10-14). No web access was used to re-check them; set `OPENAI_MODEL` if the
account uses another model. `gemini-3.1-flash-lite` has no verified price, so its cost stays null (never 0).

## Tests

| Command | Result |
|---|---|
| `backend/tests/ai-chain.test.ts` (new) | 33 tests: spec §28F items 1–20 at the backend level (mocked transports), circuit breaker, config without secrets, OpenAI strict schema, transcription/video-container/bad-request, media analysis fallback (frames + transcript to OpenAI), metering reserve/settle/fail-closed, grounding, citation scrubbing, C3 status, omitted rule → not_evaluated, unverified quote downgrade, advisory cap, drafts never applied |
| Removed: `tests/gemini.test.ts`, `tests/gemini-v2.test.ts` | They tested the deleted `GeminiAnalysis` class, v1 `validateAnalysis` and `pipeline/review.ts`; their behaviours (429/503 failover, container transcription, packing, thinking level) are covered above |
| `npm --workspace backend exec vitest -- run --maxWorkers=2` | **22 files passed, 3 skipped (DB suites); 235 passed, 31 skipped** |
| `deno check --cached-only backend/supabase/functions/*/index.ts` | all 12 pass |
| `npm --workspace backend run eval -- --deterministic-only` (rewritten on the production v2 `evaluate()` engine; offline) | 29 cases: recall 0.82, precision 1.00, 0 false alarms; deterministic-capable rules 37/37 |

Eval changes:

- 3 Arabic negation cases added.
- The prompt-injection case now also expects SYS-INJECTION, which the v2 engine detects.

## Frontend changes needed (reports wave)

- New error codes: `code:usage_unavailable`, `code:plan_feature_missing`, `code:provider_safety_blocked`,
  `code:provider_unsupported_capability`.
- Show `evidence_status` (verified / unverified / model_visual) and `advisory` on findings.
- New rule outcomes: `not_evaluated` and `needs_human_review`.
- `analysis_runs.fallback_used` / `provider_trace` belong in admin diagnostics only.

## Not done / limitations

- No live provider call was made. The OpenAI path is verified only with mocked HTTP; live verification needs
  `OPENAI_API_KEY` and an owner-approved budget.
- The circuit breaker is per Edge Function isolate, not shared across instances.
- Done in the cleanup pass: `run-clips.ts` now runs on `eval/live.ts` (same chain and engine as production); `gemini-smoke.ts` (v1 API) was removed, `npm run smoke` (`provider-smoke.ts`) replaces it.
