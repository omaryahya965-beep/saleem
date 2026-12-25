# Coverage matrix

Status on 25 December 2026, after the third round. Numbers refer to [FEATURE_INVENTORY](FEATURE_INVENTORY.md).

**What the categories mean**

- **Locally:** a real browser on a production build, the isolated database, and the results checked in that database.
  The AI is a deterministic stand-in: it proves the flow, **not** the quality of a real AI answer.
- **In production:** seen on the live site on 24 December 2026, release `91d3607`, reading only. This round's fixes are
  not live yet.
- **Partial:** the main path works, but the named part was simulated or left out.

| # | Feature | Locally | In production | What was not covered |
|---|---|---|---|---|
| 1–6 | Public pages, pricing, rulebook, sample | Full | Full | – |
| 7 | Sign-in and sign-up | Full | Sign-in only | Sign-up on the live site would create a real account |
| 8 | Password reset | Full | Not tested | The email arrived in a local mailbox; delivery by the live mail service |
| 9 | Demo accounts, all 10 roles | Full | Full | – |
| 10 | Onboarding, personal and company | Full | Page only | Needs a new account |
| 11–13 | Dashboards, workspaces | Full | Full | – |
| 14 | Notifications | Full | Full | – |
| 15 | New check: text, image, PDF, video | Full | Form only | A live check uses real AI quota |
| 16–17 | Advertisement list and page | Full | Full | – |
| 18 | Correct and check again | **Partial** | Page only | The AI's proposed text was written by the test; video correction not tested |
| 19–21 | Old links, compliance log, verification | Full | Full | – |
| 22 | Share link and brand decision | Full | Not tested | **Could not be reached in the app before this round** |
| 23 | Review queue | Full | Full | – |
| 24 | Review: assign, conditions, reject, legal, several steps | Full | Read only | – |
| 25 | Risk, self-approval, withdrawal, variations | Full | Not tested | – |
| 26 | Claims | Full | Read only | Expiry by moving the date and running the daily job |
| 27 | Disclaimers | **Partial** | Read only | No approval step tested; archiving does not exist in the interface |
| 28–29 | Products, company rules | Full | Read only | – |
| 30 | AI studio | **Partial** | Page only | Voice needs a model download, AI-written scripts need a key |
| 31 | Ask SALEEM | **Partial** | Page only | Answers with sources tested; no real AI wording |
| 32–33 | Analytics, audit | Full | Full | – |
| 34 | Team and invitations | Full | Read only | The app shows a link and sends no email |
| 35 | Campaigns, `/org/$id/campaigns/$cid` | Full | Not tested | – |
| 36 | Roles, settings, feature switches | Full | Read only | – |
| 37 | Partners, `/partner/link/$id` | Full, by link | Not tested | Sign-in by 6-digit code: see the open points in [ROUND_3_REPORT](ROUND_3_REPORT.md) |
| 38 | API keys and webhooks | **Partial** | Not tested | Keys full; an event was queued, delivery to an outside address **blocked** by design locally |
| 39 | Billing, settings, archive, export, deletion | Full | Read only | Payments are simulated in the product itself |
| 40 | Platform admin: metrics, rules, eval, calibration | **Partial** | Pages refused correctly | Publishing a rulebook left out on purpose; the evaluation page has no data to show |

The seven pages nobody had opened before are now all covered: the four `/admin` pages, `/archive/$id`,
`/org/$id/campaigns/$cid` and `/partner/link/$id`.

## Blocked or not tested

- **Real AI providers:** cost money. Everything above that involves AI used the stand-in.
- **Outside email and webhooks:** would reach real recipients.
- **Physical iPhones and Saudi mobile networks:** not available. Safari's engine was used instead.
- **Many real users at once.**
