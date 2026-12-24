# Cache strategy

Private data is cached only in the user's own browser. Nothing private is sent to a shared or public cache.

## Contract

| Data | Key begins with | Fresh for | After a refresh of the page |
|---|---|---|---|
| Lists, counters, dashboards | `promotions`, `personal`, `role-workload`, `workspace-overview`, `queue-badge` (60 s) | 30 s | shown at once, then replaced |
| Review queue | `review-queue` | 30 s | loaded again (quotes findings) |
| Organisations, memberships, settings | `orgs`, `my-memberships`, `org-settings` | 30 s | shown at once, then replaced |
| Platform admin flag | `is-admin` | 5 min | shown at once, then replaced |
| Report | `report` | 60 s | loaded again |
| Signed media addresses of a report | `report-media` | 20 min (valid for 60) | asked again |
| Rulebook, sources | `rulebook`, `sources` | 10 min | loaded again |
| Plan catalogue | `plan-catalog` | 30 min | on prerendered pages shown from the HTML, then replaced |
| Notifications | `notifications` | polled every 20 s | loaded again |
| Invoices, comments, transcripts, API keys | own keys | 30 s | never stored |

- **Kept in memory** for 30 minutes after last use.
- **Stored over a refresh** in `sessionStorage`: this tab, this user, this build of the app, at most 30 minutes and
  1 MB. It is read only after the session is confirmed, and always marked stale.
- **Change made here:** any successful action marks all work lists, counters and dashboards stale
  (`lib/api/workState.ts`).
- **Change made by somebody else:** the next notification does the same and refreshes the open advertisement. Without
  a notification, data can be 30 s old (60 s for the badge).
- **Write from cached data:** organisation switches are read again before they are written.
- **Sign-out, account switch, deletion:** memory and storage are emptied; a second tab follows.
- **Workspace switch:** the workspace is part of the key.
- **Failed requests** are not prefetched again for 60 s.

Automated proof: `qa-perf-cache.test.ts`, and `sign-out-and-change-user`, `second-tab` and `expired-session` in
`scripts/qa-functional.mjs`.

## Files served by Vercel

| Files | Cache | Why |
|---|---|---|
| `/assets/*` | one year, never asked again | the name changes with the content |
| `/sample/*`, `/demo/*`, `/brand/*` | one day, then refreshed in the background for a week | public pictures and clips without a changing name; after replacing one, visitors may see the old one for a day |
| pages | asked every time | a deployment is visible at once |

Only public data is written into prerendered pages: the plan catalogue and the public coverage figures.
