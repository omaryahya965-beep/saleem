# SALEEM AI architecture

Gemini is the primary provider and OpenAI the fallback (D233–D235, 2026-11-29). The code lives in
`backend/supabase/functions/_shared/`.

## 1. Overview

```mermaid
flowchart LR
  subgraph Functions["Edge Functions (Deno)"]
    AN[analyze<br/>analysis · transcription · try_rule]
    AS[ask]
    FX[fix]
    SD[studio]
    IR[internal-rules-draft]
    DG[diagnostics]
  end
  subgraph Shared["_shared"]
    US[usage.ts<br/>reserve / settle]
    CH[providers/chain.ts<br/>ProviderChain]
    BR[breaker.ts]
    LG[ledger.ts]
    EN[providers/analysis.ts<br/>ChainAnalysisEngine]
    GD[pipeline/grounding.ts]
    CT[pipeline/citations.ts]
    EV[pipeline/evaluate.ts<br/>rule engine]
    ST[rules/status.ts]
  end
  subgraph Providers
    G1[Gemini primary<br/>GEMINI_MODEL]
    G2[Gemini fallback<br/>GEMINI_FALLBACK_MODEL]
    O1[OpenAI Responses<br/>OPENAI_MODEL]
    O2[OpenAI transcription<br/>OPENAI_TRANSCRIPTION_MODEL]
  end
  DB[(Postgres<br/>ai_reserve / ai_settle<br/>ai_usage · analysis_runs · findings · rule_checks)]

  AN & AS & FX & SD & IR --> US --> DB
  AN --> EN --> CH
  AS & FX & SD & IR --> CH
  DG -. "free models.get probe" .-> G1 & O1
  CH --> BR
  CH --> LG
  CH --> G1 --> G2 --> O1
  CH --> O2
  AN --> GD --> EV
  EV --> CT
  EV --> ST
  AN --> DB
```

All six AI call sites go through **one** chain. The four raw Gemini `fetch` clients the audit found (ask, fix,
studio, internal-rules-draft) are gone.

## 2. Provider abstraction (`providers/types.ts`)

**Request:** `GenerateRequest<T>` contains:

- `operation`, `system`;
- `parts` (text, or base64 media);
- an optional JSON `schema` and a `parse` validator;
- `maxOutputTokens`, `temperature`, `thinking`;
- `deadline`, `maxAttempts`, `rounds`, `schemaRetries`.

**Response:** `GenerateResult<T>` contains `data`, `raw`, `provider`, `model`, `usage` (every attempt, including
failed ones), `attempts`, `fallback` and `trace`.

**Adapters** (`ProviderAdapter`): one per (provider, model). Each declares `canGenerate`, `canTranscribe`,
`accepts(mime)` and `transcribes(mime)`.

| Adapter | Transport | Structured output | Media |
|---|---|---|---|
| `GeminiAdapter` | `npm:@google/genai@3.3.0` (SDK retry disabled) | `responseJsonSchema` | images; audio/video containers (≤ 8 MiB inline) |
| `OpenAIAdapter` | `fetch` → `/v1/responses` | `json_schema`, strict (every object closed, optional properties made nullable, null added to optional enums) | images as `input_image` data URLs, `detail: "high"` (frames carry small disclosure text); **no** inline audio/video |
| `OpenAITranscriber` | `fetch` → `/v1/audio/transcriptions` (`verbose_json`, segments) | — | wav, mp3, m4a, ogg, webm (≤ 25 MB) |

## 3. Provider selection and failover (`providers/chain.ts`, `providers/errors.ts`)

The default chain is `AI_PROVIDER_CHAIN=gemini,openai`:

1. `GEMINI_MODEL` (default `gemini-3.8-flash`; the owner's environment sets `gemini-3.6-flash`)
2. `GEMINI_FALLBACK_MODEL` (optional; the owner's environment sets `gemini-3.1-flash-lite`)
3. `OPENAI_MODEL` (default `gpt-6.2-sol`) for generation, and `OPENAI_TRANSCRIPTION_MODEL` (default `whisper-1`) for
   speech

### Verified model choice (2026-11-29)

Sources: Google [models](https://aistudio.google.com/docs/models) and [pricing](https://aistudio.google.com/docs/pricing);
OpenAI [models](https://developers.openai.com/api/docs/models), [pricing](https://developers.openai.com/api/docs/pricing),
[deprecations](https://developers.openai.com/api/docs/deprecations),
[speech to text](https://developers.openai.com/api/docs/guides/speech-to-text),
[structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs),
[images](https://developers.openai.com/api/docs/guides/images-vision), [PDF files](https://developers.openai.com/api/docs/guides/pdf-files).
Every ID below was also confirmed for the project's keys with the free list endpoints (OpenAI `GET /v1/models`,
Gemini `models.list`) and live calls (see `SALEEM_LIVE_AI_VERIFICATION.md`).

| Role | Model | Status | Input | Structured output | Price (USD / 1M tokens, standard) | Why |
|---|---|---|---|---|---|---|
| Gemini primary | `gemini-3.6-flash` (env) / `gemini-3.8-flash` (code default) | stable; 3.8 is the newest Flash | text, image, video, audio, PDF; 1,048,576 in / 65,536 out | yes | 0.75 in · 0.075 cached · 3.75 out (thinking included); **doubles on 2027-01-01** (1.50 / 0.15 / 7.50) | multimodal (frames + Arabic audio in one model), structured output, low latency; both cost the same, 3.8 is newer |
| Gemini alternative | `gemini-3.1-flash-lite` | stable | same | yes | 0.25 in (audio 0.50) · 0.025 cached · 1.50 out | a different model family, so a 3.x Flash overload does not take both links down; cheapest |
| OpenAI generation | `gpt-6.2-sol` | current ("balance intelligence and cost") | text, image (no audio/video input); 1.05M context, 128K out | yes (strict `json_schema`) | 2.00 in · 0.10 cached · 10.00 out (> 272K input: 2× / 1.5×) | same price as `gpt-6.1-sol` (still served, not deprecated), newer; `gpt-6-luna` is cheaper but weaker for Arabic legal nuance |
| OpenAI speech | `whisper-1` | **deprecated, shutdown 2027-02-26** | wav, mp3, m4a, ogg, webm, mp4 ≤ 25 MB | `verbose_json` segments | 0.006 / min | the only OpenAI model whose API returns segment timestamps; `gpt-transcribe` (the replacement, 0.0045/min) returns text only, so it cannot feed the timed evidence checks |

**Before 2027-02-26** the Whisper fallback must be replaced (options: `gpt-4o-transcribe-diarize` has the same
shutdown date; `gpt-transcribe` without timestamps would need a different evidence-timing approach; or rely on
Gemini transcription alone). Recommendation: set `GEMINI_MODEL=gemini-3.8-flash` (same price as 3.6, newer) after a
short live comparison on the eval set; the live verification ran on the owner's configured `gemini-3.6-flash`.

**OpenAI input formats (verified):** images go as `input_image` with a base64 data URL (`detail` low / high /
original / auto); PDFs could go as `input_file` (`file_data` data URL + `filename`, ≤ 50 MB, text + page images),
but SALEEM never sends raw PDFs: the browser renders pages to JPEG and extracts the text layer, and both providers
receive those. Strict structured outputs need every property required and `additionalProperties: false`; SALEEM's
schemas use no unsupported keyword (`allOf`, `not`, `if/then/else`).

A provider without a key is not in the chain. With no provider at all, the job fails at once with
`code:provider_not_configured`.

| Failure (classified) | Action |
|---|---|
| `bad_request` (permanent input error), `safety_blocked` (Gemini SAFETY/PROHIBITED finish, OpenAI refusal or content filter, HTTP 400 content policy) | **stop**: thrown at once, never sent to another provider (safety restrictions are never bypassed) |
| `missing_key`, `invalid_key`, `no_access` | skip every model of that provider |
| `insufficient_quota` (daily or billing quota), `model_not_found`, `unsupported_capability` | skip this model |
| `rate_limited` (per-minute 429), `overloaded` (503), `provider_down` (other 5xx, timeout, network) | next link at once; this link may be retried in a later round |
| schema-invalid answer | one corrective re-prompt on the same model, then the next link |
| every link failed | typed `ProviderError`; **never** a fabricated result |

**Bounds:**

- at most 6 attempts per call (all providers together);
- a 120 s analysis deadline, or 2 × 90 s + 2 s for transcription;
- a 90 s per-request ceiling, lowered so that **each untried later link keeps 25 s** (never below 30 s or above the
  remaining deadline): a hung primary is cut at 70 s of a 120 s analysis, leaving time for the alternative model and
  OpenAI (before, a hang could take 90 s and starve the fallbacks);
- permanent failures (invalid key, model not found, quota exhausted) move on **without any wait**; backoff rounds
  (3 / 8 / 15 s plus jitter) only retry transient failures, only when the deadline allows;
- an answer cut off at the output limit (Gemini `MAX_TOKENS`, OpenAI `incomplete: max_output_tokens`) is not
  re-prompted on the same model (it would be cut and billed again): the next link is tried.

**No duplicate provider calls for one analysis** (`analyze/index.ts`): the submission is claimed with one
conditional UPDATE (`queued`/`failed`, or a heartbeat older than 45 s), so a double click, a second tab or a resume
racing a retry cannot start a second worker; the loser answers `running`. While the pipeline runs, a 15 s heartbeat
keeps the claim fresh, so a long provider call is never mistaken for a dead worker. Both share one reservation
(ref = submission id), so nothing is counted twice. No migration was needed.

**Circuit breaker** (`breaker.ts`):

- 3 consecutive transient failures skip that link for 60 s;
- key or access failures skip it for 10 min;
- the state is kept per Edge Function isolate.

**Transparency:**

- Each attempt is recorded in a `Ledger`: provider, model, ok, failure, duration and tokens.
- `analysis_runs.provider_trace`, `fallback_used`, `llm_provider` and `llm_model` record what actually answered.
- A fallback result is never presented as the primary model's.
- The details are visible in admin diagnostics, not to ordinary users.

## 4. How each operation maps to providers

| Operation | Gemini | OpenAI fallback | Notes |
|---|---|---|---|
| Ad analysis (text / image / video / PDF) | frames + transcript + caption, schema v2 | **same frames (JPEG) + transcript text**; raw video is never sent | frames merged and packed into ≤ 12 MB batches; a batch invalid on every provider is marked failed (partial coverage) |
| Transcription | WAV, or the original container when the browser could not extract audio | Whisper (segment timestamps) | uncertain segments are kept and flagged |
| try_rule, Ask, Fix, Studio script, rule drafting | structured output | structured output | each metered (§5) |
| Diagnostics | free `models.get` probe | free `models/{id}` probe | platform totals for platform admins only |

**OpenAI limits (honest and safe):**

- OpenAI generation never receives audio or video (the Responses API takes text and images only); an inline
  `audio/*` part is `unsupported_capability` for that link, so the chain skips it rather than sending something
  it cannot read.
- Whisper transcribes the browser WAV or the original MP4/WebM container (≤ 25 MB); a QuickTime (`.mov`) container
  whose audio the browser could not decode is readable by Gemini only. If Gemini is down for such a file, the
  transcription is marked failed (coverage partial → human review) and the visuals are still analysed.
- PDFs: both providers get the page JPEGs and the browser's text layer; a page without a text layer is read by
  the model (OCR) and its text is treated as model-read evidence (§6), not as independent text.
- Audio-only ads are not a supported content type.

## 5. Usage accounting (`_shared/usage.ts` + SQL `ai_reserve` / `ai_settle`)

```mermaid
sequenceDiagram
  autonumber
  actor U as User (browser)
  participant FE as Frontend
  participant AN as analyze
  participant DB as Postgres
  participant CH as ProviderChain
  participant G as Gemini
  participant O as OpenAI
  participant EV as evaluate()

  U->>FE: upload ad (+ caption, context)
  FE->>FE: frames 1/s ≤768px, WAV 16 kHz, PDF pages + text
  FE->>DB: storage upload + insert submission (path must be <uid>/<id>/…)
  FE->>AN: invoke analyze {submission_id}
  AN->>DB: ai_reserve(analysis, user, org, ref = submission)
  DB-->>AN: ok (or reused for a resume) / refusal (demo_quota, quota_exceeded, rate_limited)
  AN-->>FE: 202 (work continues in the background)
  AN->>AN: path prefix check before any service-role download
  AN->>CH: transcribe(audio)
  CH->>G: generate (transcript schema)
  alt Gemini 429 / 503 / timeout on both models
    CH->>O: audio/transcriptions (Whisper)
  end
  AN->>CH: analyzeV2(frames, transcript, applicable rules)
  CH->>G: generate (schema v2)
  alt Gemini unavailable
    CH->>O: responses (frames as images + transcript)
  end
  CH-->>AN: output + ledger (attempts, tokens, trace)
  AN->>EV: deterministic checks + model output + grounding + citations
  EV-->>AN: findings (evidence_status, advisory), rule_checks (incl. not_evaluated)
  AN->>DB: findings, rule_checks, provider_trace, cost; seal log
  AN->>DB: ai_settle(succeeded | failed, provider, model, attempts, fallback, tokens, cost)
  FE->>DB: poll + read report
```

- **Atomic:** the reservation runs under `pg_advisory_xact_lock` on the subject, so concurrent jobs cannot exceed a
  limit.
- **Idempotent per `(ref, capability)`:** resumes, browser retries (D228) and provider fallbacks of the same job count
  **once**. A resumed run can no longer bypass the limits.
- **Limits, in order:**
  1. the plan entitlement (`plans.limits`, per calendar month);
  2. a lower org override;
  3. the demo daily cap (`DEMO_AI_DAILY_LIMIT`);
  4. the hourly cap (`ANALYZE_RATE_LIMIT_PER_HOUR` for analyses, `AI_HOURLY_LIMIT` for everything else).
- **Settlement:**
  - `succeeded` counts against the allowance.
  - `failed` (providers tried, all failed) keeps the provider cost for accounting but does **not** count against the
    user's allowance.
  - `released` means no provider work was done.
  - Stale reservations (older than 30 min) are released by cron.
- **Fails closed:** if metering itself is unavailable, the request is refused (`code:usage_unavailable`), except under
  `SALEEM_TEST_PROVIDER=deterministic` on the isolated stack.
- **Cost:**
  - from `pipeline/cost.ts` prices, or `PRICE_<MODEL>` overrides;
  - **unknown prices are stored as null, never 0**;
  - `gemini-3.1-flash-lite` has no verified price, so a run it answers has null cost.

## 6. Accuracy controls (D234)

| Control | Where | Behaviour |
|---|---|---|
| Evidence grounding | `pipeline/grounding.ts` | Each model quote must appear in the caption, post text, a transcript segment, OCR or PDF text. Matching tolerates diacritics, tatweel, alef/yaa/taa-marbuta forms, punctuation and one-letter prefixes, plus ≥ 80 % word overlap for quotes of 3+ words. Timestamps must fall inside the media and near the matching segment or frame (±1.5 s). Visual findings must reference a frame that was actually sent (`model_visual`). |
| Model-read text is not independent evidence | `pipeline/grounding.ts`, `analyze` | on-screen text (OCR) and PDF pages without a text layer are written by the model itself: a quote found **only** there is `model_visual` when that frame/page was sent, otherwise `unverified`, never `verified` |
| Contradicted "missing" claims | `evaluate.ts` | a model `missing_required` finding for a rule whose SALEEM check found the element (registry check passed; MAW-01 disclosure found) is an unverified warning for human review, never a violation (found by the live run) |
| Unverified evidence | `evaluate.ts` | `evidence_status = unverified`: violation → warning, rule outcome `needs_human_review` |
| Omitted rules | `evaluate.ts` | the model did not evaluate the rule → `not_evaluated` (never `passed`); "failed" without a finding → `needs_human_review` |
| Uncertain speech | `transcript.ts`, `evaluate.ts` | uncertain segments never confirm evidence; flagged transcription → `needs_human_review` |
| Citation integrity | `pipeline/citations.ts` | structured citations come only from the rule row; article references in model free text that are not the rule's own `article_ref` are removed and flagged |
| Advisory rules | `rules/status.ts`, `evaluate.ts` | `advisory` rules (technically evaluable, not legally reviewed) produce warnings flagged `advisory = true`, never violations |
| Default-warning rules | `evaluate.ts` | subjective rules stay at warning |
| Arabic negation | `rules/deterministic.ts` | «غير مدفوع» and «بدون إعلان» are not disclosures; «لا يعالج» is not a claim; «معدل» in a rate is not an AI disclosure |
| Prompt injection | `providers/prompt.ts` | content is wrapped as untrusted `<ad_content>` and injection attempts are reported as SYS-INJECTION |

## 7. Environment (server side only; names only)

| Variable | Purpose |
|---|---|
| `AI_PROVIDER_CHAIN` | provider order (default `gemini,openai`) |
| `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL`, `GEMINI_THINKING_LEVEL` | Gemini |
| `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_TRANSCRIPTION_MODEL` | OpenAI fallback |
| `ANALYZE_RATE_LIMIT_PER_HOUR`, `AI_HOURLY_LIMIT`, `DEMO_AI_DAILY_LIMIT` | caps |
| `PRICE_<MODEL>` | price override (`in,cached,out` per 1M tokens) |
| `SALEEM_TEST_PROVIDER=deterministic` | isolated-stack test engine (refused on `*.supabase.co`) |

See `backend/supabase/functions/.env.example`. Keys are never exposed to the frontend, logged or returned
(`providerConfig()` holds no secrets).

## 8. Tests

All mocked: no request leaves the machine.

| File | Tests | What |
|---|---|---|
| `backend/tests/ai-chain.test.ts` | 33 | the owner's §28F list 1–20 (below), circuit breaker, config without secrets, OpenAI strict schema |
| `backend/tests/ai-failover.test.ts` | 28 | invalid Gemini key (401 / `API_KEY_INVALID`) skips the provider without backoff and opens the circuit for 10 min; daily quota vs per-minute 429 (Gemini and OpenAI bodies); 503 on both Gemini models; model not found; per-attempt timeout budget (a hung primary cut at 70 s, fallbacks still run inside 120 s); bounded attempts; truncation not re-prompted (Gemini `MAX_TOKENS`, OpenAI `max_output_tokens`, tokens still recorded); schema-invalid on every link; both providers down; no provider; safety refusals final (Gemini SAFETY finish, prompt block, OpenAI refusal, content filter, HTTP 400 content policy; refused analysis batch never re-sent); provider/model reporting; ledger tokens and cost across failed attempts; unknown price → null, override; Whisper per minute and Flash-Lite audio price; current prices and the 2027 increase; one reservation and one settlement per job with fallback; OpenAI request format (`input_image`, `detail: high`, strict `json_schema`, `store: false`); no inline audio/video to OpenAI; optional enums nullable; Whisper vs `gpt-transcribe` |
| `backend/tests/ai-grounding-eval.test.ts` | 25 | the synthetic Arabic set `backend/eval/synthetic-ar.json`: 16 grounding cases (exact, diacritics, ة/ه and prefixes, timed speech, wrong time, outside the clip, fabricated, uncertain speech only, wrong modality label, OCR-only on a sent frame → model_visual, OCR-only off-frame → unverified, visual frames, absences, negated sentences), 6 citation cases (Arabic, English, Arabic-Indic digits, rule without reference), and the MAW-01 contradiction guard found live |

The owner's §28F list covered by `ai-chain.test.ts`:

1. Gemini succeeds
2. the primary model fails and the alternative model succeeds
3. Gemini is unavailable and OpenAI succeeds
4. quota exhausted
5. 429
6. 503
7. timeout
8. missing or invalid key
9. malformed output
10. OpenAI fallback unavailable
11. both providers fail
12. duplicate request or resume (reservation reused)
13. retry limit
14. usage limit (typed refusals; fails closed)
15. transcription fallback (Whisper; uncertainty preserved)
16. media analysis fallback (OpenAI gets frames + transcript)
17. fabricated evidence
18. omitted rule
19. unsupported capability
20. safety refusal (no fallback)

Other checks:

- **Live:** `backend/eval/live-verify.ts` (budget-controlled, 16 mandatory cases + 5 feature checks). Run on
  2026-11-29 within the owner's US$5 budget: 21/21 verified, US$0.173 in 27 requests. See
  `SALEEM_LIVE_AI_VERIFICATION.md`.
- **Eval:** `npm --workspace backend run eval -- --deterministic-only`, on the production `evaluate()`, offline. 29
  cases: recall 0.82, precision 1.00, 0 false alarms; 36/36 on the deterministic-capable rules. This measures the
  regex engine on hand-written cases, **not** model accuracy.
- **Integration:** a demo seed with `DEMO_ANALYZE=1 ISO_TEST_PROVIDER=1` runs the real `analyze` function, with
  metering, grounding and outcomes, on the deterministic test engine.

## 9. Known limitations

- The deployed `analyze` function has not been run end to end against real providers (isolated stack with
  `ISO_ALLOW_REAL_AI=1`). The live harness calls the same chain, adapters and engine directly.
- `whisper-1` (the only OpenAI transcription model with segment timestamps) shuts down on **2027-02-26**. Before
  then the speech fallback must be replaced or dropped (§3).
- Gemini 3.x Flash prices double on 2027-01-01 (already in `cost.ts`).
- The circuit breaker is per isolate. A cold instance retries a failing provider once before tripping.
- If a worker dies in the middle of the model step, the provider attempts of that step are not in the stored ledger
  (it is saved per step). The resumed run records its own attempts; the lost ones are billed by the provider but
  missing from `ai_usage`.
- The worst-case analysis wall clock (≈ 182 s transcription + 120 s analysis) may exceed the hosted Edge limit. The
  run resumes on the next invocation, and resumes are idempotent for metering.
- Citations show the rule's own `article_ref` only. The REG stream's source-verification fields (verified URL,
  verification status) are not yet in the rule rows; once they are, they should be added to the finding citation
  (`evaluate.ts`), so the report can tell "article verified" from "source unconfirmed".
