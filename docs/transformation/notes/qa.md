# QA stream notes (quality assurance and security)

**Status:** in progress (2026-11-29). Isolated stack only (5442x, preview :3200); no paid AI; screenshots in
`D:\saleem-shots\qa\` (outside the repository).

Owned: `frontend/e2e/**`, `frontend/playwright*.config.*`, `scripts/e2e-iso.mjs`, `scripts/qa-*.mjs`,
`frontend/src/features/reports/**` (except rule-reference links), `backend/tests/qa-*.test.ts` (new QA tests),
this file.

## 1. The three e2e failures of the previous transformation (§30 of the final report)

_See section filled below._

## 2. Security and isolation

_See section filled below._

## 3. Content Security Policy

_See section filled below._

## 4. Bug list

| ID | Severity | Owner | Where | What | Status |
|---|---|---|---|---|---|

## 5. Tests run

| What | Result |
|---|---|

## 6. Commits

## 7. Incidents

- 17:13: my first lock attempt used `mkdir … && …; rm -rf .iso/heavy.lock`, so when `mkdir` failed (lock held by
  another stream) the `rm` still ran and removed that stream's lock. I re-created it at once with an "UNKNOWN" owner
  note (the holder released it normally). All later runs use a helper that only removes a lock whose owner file says
  `QA`. The session scratchpad is shared between streams (FE's `withlock.sh` replaced mine there); QA files now live
  in `scratchpad/qa/`.
