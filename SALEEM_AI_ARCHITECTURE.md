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
| `OpenAIAdapter` | `fetch` → `/v1/responses` | `json_schema`, strict (every object closed, optional properties made nullable) | images as data URLs; **no** inline audio/video |
| `OpenAITranscriber` | `fetch` → `/v1/audio/transcriptions` (`verbose_json`, segments) | — | wav, mp3, m4a, ogg, webm (≤ 25 MB) |

## 3. Provider selection and failover (`providers/chain.ts`, `providers/errors.ts`)

The default chain is `AI_PROVIDER_CHAIN=gemini,openai`:

1. `GEMINI_MODEL` (default `gemini-3.8-flash`)
2. `GEMINI_FALLBACK_MODEL` (optional, e.g. `gemini-3.1-flash-lite`)
3. `OPENAI_MODEL` (default `gpt-6.1-sol`) for generation, and `OPENAI_TRANSCRIPTION_MODEL` (default `whisper-1`) for
   speech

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
- a 90 s per-request ceiling;
- rounds after a backoff of 3 / 8 / 15 s plus jitter, only when the deadline allows.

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

**No equivalent fallback for:** a video whose audio the browser could not decode. Only Gemini reads the original
container; OpenAI can then transcribe only if a WAV exists. Audio-only ads are not a supported content type.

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

`backend/tests/ai-chain.test.ts`: 33 mocked tests. Every provider is mocked and no request leaves the machine. They
cover the owner's §28F list:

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

They also cover the circuit breaker, config without secrets, and the OpenAI strict schema.

Other checks:

- **Eval:** `npm --workspace backend run eval -- --deterministic-only`, on the production `evaluate()`, offline. 29
  cases: recall 0.82, precision 1.00, 0 false alarms; 37/37 on the deterministic-capable rules. This measures the
  regex engine on hand-written cases, **not** model accuracy.
- **Integration:** a demo seed with `DEMO_ANALYZE=1 ISO_TEST_PROVIDER=1` runs the real `analyze` function, with
  metering, grounding and outcomes, on the deterministic test engine.

## 9. Known limitations

- **No live provider call has been made in this work.** The OpenAI path is verified with mocked HTTP only.
  - A live check needs `OPENAI_API_KEY` and an owner-approved budget: `npm --workspace backend run smoke`.
  - A Gemini accuracy evaluation on real ads (`npm run clips`) needs the same approval.
- The OpenAI default model IDs come from the repo's documented price table (checked 2026-10-14), not re-verified
  online. Set `OPENAI_MODEL` explicitly before enabling the fallback.
- The circuit breaker is per isolate. A cold instance retries a failing provider once before tripping.
- The worst-case analysis wall clock (≈ 182 s transcription + 120 s analysis) may exceed the hosted Edge limit. The
  run resumes on the next invocation, and resumes are idempotent for metering.
