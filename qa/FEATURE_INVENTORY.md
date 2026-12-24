# Feature inventory

48 route files (47 pages plus `/styleguide`, which is a 404 in production) and 40 features. "Data" names the main
tables or RPCs, taken from `frontend/src/lib/api/`.

| # | Feature | Route | Who | Data |
|---|---|---|---|---|
| 1 | Landing page | `/` | everyone | prerendered |
| 2 | Audience pages | `/individuals`, `/business` | everyone | prerendered |
| 3 | Pricing | `/pricing` | everyone | `plan_catalog` |
| 4 | Public rulebook and rule detail | `/rules`, `/rules/$code` | everyone | `rulebook_versions`, `rules`, `regulatory_sources` |
| 5 | Sample report | `/sample` and 4 demo checks | everyone | demo rows |
| 6 | Privacy, terms | `/legal/$doc` | everyone | static |
| 7 | Sign-in, sign-up | `/login`, `/signup` | visitors | Supabase Auth |
| 8 | Password reset | `/forgot-password`, `/reset-password` | visitors | Supabase Auth (email) |
| 9 | Demo accounts (9 company roles, 1 individual) | `/login` | visitors | `demo-login` |
| 10 | Onboarding | `/welcome` | new users | `ensure_personal_workspace` |
| 11 | Company dashboard by role | `/dashboard` | members | `promotions`, `workspace_overview` |
| 12 | Personal dashboard | `/dashboard` | individuals | `submissions`, `personal_ai_allowances` |
| 13 | Workspace switcher | shell | all | `organizations`, `personal_workspaces` |
| 14 | Notifications | shell | signed in | `notifications` (polled, 20 s) |
| 15 | New check: text, image, PDF, video | `/new` | signed in | `submissions`, `media`, `analyze` |
| 16 | Advertisement list, search, saved views | `/promotions` | signed in | `promotions`, `saved_views` |
| 17 | Advertisement page: report, info, comments, versions, history | `/promotions/$id` | signed in | `analysis_runs`, `comments`, `review_events` |
| 18 | Correct and re-check | `/promotions/$id/fix` | editors | `correction_jobs`, `fix` |
| 19 | Old check links | `/checks/$id` | signed in | redirect to the advertisement |
| 20 | Compliance log (print, seal) | `/checks/$id/log` | signed in | `compliance_logs` |
| 21 | Log verification | `/verify/$id` | everyone | `verify_compliance_log` |
| 22 | Share link and brand decision | `/share/$token` | link holders | `get_shared_report`, `submit_share_review` |
| 23 | Review queue | `/queue` | reviewers, managers | `promotions`, `analysis_runs` |
| 24 | Review workflow: assign, decide, escalate, conditions, steps | advertisement page | by role | `decide_promotion` and related RPCs |
| 25 | Risk acceptance, self-approval, withdrawal, variations | advertisement page | by role | `decide_risk`, `self_approve`, `create_variation` |
| 26 | Claims and evidence library | `/claims` | members | `claims`, `evidence` |
| 27 | Disclaimers | `/disclaimers` | members | `disclaimers` |
| 28 | Products | `/products` | members | `products` |
| 29 | Company rules | `/company-rules` | members | `internal_rules` |
| 30 | AI studio | `/studio` | by plan | `studio` |
| 31 | Ask SALEEM | `/ask` | by plan | `ask` |
| 32 | Analytics | `/analytics` | managers | `org_metrics` |
| 33 | Audit trail | `/audit` | by role | `review_events` |
| 34 | Team, invites | `/org`, `/org/$id`, `/invite/$token` | managers | `org_members`, `org_invites` |
| 35 | Campaigns | `/org/$id/campaigns/$cid` | members | `campaigns` |
| 36 | Roles and organisation settings | `/roles`, `/features` | managers | `org_settings`, `approval_presets` |
| 37 | External partners | `/partner/$token`, `/partner/link/$id` | partners | `partner_links` |
| 38 | API keys and webhooks | `/features` | managers | `api_keys`, `webhook_endpoints` |
| 39 | Billing (simulated checkout), settings, archive, data export, deletion | `/billing`, `/settings`, `/archive` | signed in | `my_subscription`, `account` |
| 40 | Platform admin | `/admin/{metrics,rules,eval,calibration}` | platform admin | `rules`, `eval_runs` |
