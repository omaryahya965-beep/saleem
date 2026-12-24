# Planned improvements

Agreed with the owner on 25 December 2026. **Not part of the round 3 release.** Each is a change of business rules and
needs its own migration, tests and release.

## 1. Every paid AI execution counts

**Rule:** each check that actually calls a paid AI provider counts toward the limits that apply to it (plan, demo).
Showing a saved result does not.

- **Today:** usage is counted per advertisement version and month.
- **To do:** count per execution in `ai_reserve` / `ai_settle`; keep counting an interrupted check that resumes only once;
  tell the user before a repeated check that it uses one of theirs.
- **Tests:** a first check, a repeat after changed details, a repeat after a new rulebook, a resumed check, a saved result,
  a refused check that must keep the earlier report visible.
- **Decide first:** whether a repeat caused by a new rulebook version counts, since the customer did not ask for it.

## 2. A new review period after resubmission

**Rule:** a resubmitted advertisement gets a new review period. The first submission date and the complete history stay.

- **Today:** `submitted_at` keeps the first submission, and the period is counted from it.
- **To do:** a second date for the latest submission; use it in `public.review_overdue` **and** `frontend/src/lib/overdue.ts`
  (they must stay identical); fill it for existing ads from `review_events`.
- **Tests:** resubmission after a long wait is not overdue; a passed deadline still is; reports keep the first date.

## 3. Database region

Stays in Sydney. Look at it again when response times from Saudi home and mobile connections have been measured
([REGION_STRATEGY](REGION_STRATEGY.md)).
