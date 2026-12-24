# Backend optimisations

**One Edge Function changed: `demo-login`.** Redeploying it is optional and saves company demo roles about 350 ms at
sign-in. The new frontend works with the old function, and the old frontend with the new one.

- The number of API round trips dropped through the frontend's queries; the API itself stayed the same.
- The database policy change is in [DATABASE_OPTIMIZATIONS](DATABASE_OPTIMIZATIONS.md).
- Reviewed and left alone: functions already run beside the database (`x-region`), and the preflight answers are cached
  for an hour.
- `demo-login` still returns only the one-time token, as its test requires. After answering, it writes the shared
  company account's organisation and role into the account's own metadata, which the browser receives with the session.
  It decides nothing: the database still checks every row, and a wrong note is replaced by the memberships.
- In the same function the individual's hourly limit is checked beside the first reads, still before anything is created.

AI: no provider, model or prompt was changed and no paid request was made. The deterministic evaluation gives the same
result as before (36 expected findings, 36 found).
