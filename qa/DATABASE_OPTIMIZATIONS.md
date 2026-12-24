# Database optimisations

One migration: `20261224100000_perf_promotions_read_policy.sql`.

**Problem.** The policy that decides who can read an advertisement called a function for every candidate row, before
sorting and limiting. At 5,000 advertisements each dashboard query took more than 300 ms.

**Change.** The same rule is written directly in the policy, and the caller's organisations are read once per query
through a new function, `my_org_ids`, which only returns the caller's own organisations and cannot be called by
anonymous visitors.

| Query (5,000 advertisements) | Before | After |
|---|---|---|
| Dashboard counters | 311 ms | 4.0 ms |
| Advertisement list | 313 ms | 5.5 ms |
| Queue badge | 322 ms | 3.1 ms |
| Overview | 14.6 ms | 14.6 ms |

**Access is unchanged.** For every role tested, the old function and the new policy allow the same rows: 7 checks in
`tests/p27_promotions_read_policy.test.sql` (owner, reviewer, viewer, creator, legal, partner, external reviewer), and an independent review compared the
rule term by term.

**Migration checks.** Upgrade of a filled database, rollback and re-apply: data intact. All 74 migrations from an empty
database: pass. No data is changed, and the rollback file is in `backend/supabase/rollbacks/`.

**No index was added.** With the policy fixed, the existing indexes are enough; more would only slow down writes.
