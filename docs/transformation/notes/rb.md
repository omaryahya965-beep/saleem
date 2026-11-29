# RB stream notes (rulebooks)

Status: **done** (2026-11-29). Verified by the coordinator: frontend tsc clean, lint 0 errors, 36 test files / 183 tests pass.

## What changed, in one paragraph

`/rules` now shows one of three rulebooks, chosen from the session and the **active** workspace: public (signed
out, public chrome), individual (personal workspace) and organisation (active organisation). All three read one data
layer (`useRulebookData`): rules of the active rulebook version, packs and sources from the database, each rule with
its C3 effective status from `lib/rules/status.ts`, and coverage computed client-side from the same rows. The silent
199-rule fallback catalogue is gone. Every rulebook string is in the `rb` i18n module.

## Verified defects (before the change)

All seven audit defects were confirmed in the code before fixing:

- `RulebookPage.tsx` counted and labelled `review_state === "active" || is_active` as «سارية ومطبقة» (238 rules shown
  in force; 15 actually evaluated, now 12 on the isolated stack + 3 system checks).
- Invented dialog facts: «المادة النظامية المعتمدة», «تنطبق على كافة المواد…», «نص الإعلان، تفريغ الصوت…», a fixed
  `2026-11-18` last-verified date.
- `fetchRulebook` replaced the DB result with `saudiRulesCatalog.ts` when it had < 150 rows or errored, with an invented
  version row («النسخة المكتملة», «كافة القواعد…»). It is also used by `fetchReport`, so reports could cite catalogue rows.
- About 75 hardcoded Arabic strings in `RulebookPage.tsx`.
- Status vocabulary `pending_review` / `superseded` that the DB constraint does not allow.
- `RulePacks.tsx` `OrgPackSettings` (pack switches, «include drafts») that the engine ignores since D217, picking the
  **first managed org**, not the active workspace. `OverridesCard` was rendered with regulatory rules as candidates,
  but the engine honours overrides only for `INT-*` rules (`applyOverrides`), which are not in `rules`: no effect.
- `/rules` showed org management (pack settings) to anyone signed in who managed any org, in any workspace.

## Design decisions per context

### A. Public (`/rules`, signed out)

- Public chrome (cream/forest/gold), editorial heading, one lead sentence, rulebook version.
- **"What SALEEM applies today"** first: one honest summary line and a per-authority table (applied, with the
  illustrative count, advisory, not yet applied). Archived rules and SALEEM system checks are not coverage.
- A collapsed "what the statuses mean" legend.
- Browse: search, authority / sector / status filters, rules grouped by authority (collapsed; searching or picking an
  authority opens them; e2e test ids `rule-results`, `rule-group-toggle-<AUTH>` kept), rule cards with status,
  maximum finding level, summary and official source with its verification label.
- Rule window: status + plain meaning, requirement, official reference (source, article, source date, verification),
  official Arabic text when present, applicability, how SALEEM checks it, evidence policy, legal review record.
  Missing fields read «غير متوفر» or are hidden; a homepage-only citation (DB `citation_scope`) is labelled as such.
  No pack, check keys, model instructions or admin actions.
- A "SALEEM is not a regulator" notice with a link to the sample report.

### B. Individual (`/rules`, personal workspace)

- Header with the primary action **"Check an ad against these rules"** → `/new`.
- **Common requirements for creators** first: disclosure (MAW-01), Mawthooq licence + brand agreement (MAW-04/03/02),
  AI disclosure (AI-01), claims (COM-01), content standards (CNT-01..06). Each topic lists its database rules with
  status (click → rule window). A topic whose rules are absent from the database is not shown.
- Examples: only for disclosure, AI and claims, labelled «مثال توضيحي لصياغة مقترحة، وليس نصاً نظامياً». Their
  wording comes from the seeded rule data (the disclosure words in MAW-01's check, the suggested fixes in the demo
  findings), never presented as regulation text.
- Limitations notice (not a regulator, illustrative rules, Mawthooq/contract checked from user input).
- Coverage line, with the per-authority table behind a disclosure; then all rules (same browser). No org management.

### C. Organisation (`/rules`, active organisation)

- Header: organisation name, "Check an ad" only when `canSeePage("new")`.
- **Regulatory coverage** for the organisation's sector: `org_settings.sector` → `recommend_authorities(_sector)` (the
  same server function the ad form uses); those authorities are marked «قطاعك» and listed first. Without a sector, a
  prompt (with a "set the sector" link to `/org/$id` for `manage_settings` roles). A line states that every analysis
  considers every authority (D217).
- **Company rules** card: "Open company rules" when `canSeePage("companyRules")` (role + `internal_rules` flag);
  when the flag is off and the role can manage features, a link to `/features`; otherwise hidden.
- All rules with status (same browser, the sector's authorities listed first); the rule window also shows the pack and sector.
- **Rule packs**, in a collapsed secondary area, as read-only information (counts per pack by status) with the D217
  explanation. The pack switches, «include drafts» and the rule-override card are removed: none had a server effect.
- Platform admins (any signed-in context) get "Change review state" in the rule window (RPC re-checks; `advisory` is
  offered, matching the DB stream's `set_rule_review_state`).

### Context resolution

`RulebookPage` uses `useAuth` + `useOrgPicker` (read only): not ready → skeleton; signed out → public; memberships
loading → skeleton; `picker.mode === "organization"` → organisation (the active org id and role); else personal.
Direct URLs work in each context; `?q=` pre-fills the search and `?rule=CODE` opens a rule (shareable, replaces history).

## Status mapping (C6 = C3)

| Effective status | Condition | Evaluated | Label (ar / en) | Tone | Coverage bucket |
|---|---|---|---|---|---|
| `inactive` | `is_active = false` | no | غير مفعّلة / Inactive | outline | excluded |
| `archived` | review_state archived | no | مؤرشفة / Archived | outline | excluded |
| `draft` | review_state draft (or any unknown state) | no | مسودة / Draft | outline | not yet applied |
| `legal_review` | review_state legal_review | no | قيد المراجعة القانونية / In legal review | neutral | not yet applied |
| `system` | active + pack `sa-system`/`saleem-system` | yes | فحص من سَليم / SALEEM check | neutral | excluded (not a regulation) |
| `applied_illustrative` | active + legal_status ≠ `legally_reviewed` | yes | مطبّقة · توضيحية / Applied · illustrative | green | applied (illustrative count) |
| `applied` | active + `legally_reviewed` | yes | مطبّقة / Applied | green | applied |
| `advisory` | review_state advisory | yes, capped at warning | استرشادية / Advisory | amber | advisory |

Identical to `backend/supabase/functions/_shared/rules/status.ts` and `public.rule_effective_status` (checked).
One edge: SQL treats `is_active IS NULL` as inactive, TS treats null as active (as the engine does); the column is
`NOT NULL`, so it cannot differ in practice.

## Files

Added:

- `frontend/src/lib/rules/status.ts` (C6), `frontend/src/lib/rules/coverage.ts` (client-side mirror of
  `rulebook_coverage` per authority).
- `frontend/src/features/rulebook/useRulebookData.ts` (shared data layer), `parts.tsx` (status badge, coverage
  table, legend, rule browser, rule window, states), `PublicRulebook.tsx`, `PersonalRulebook.tsx`, `OrgRulebook.tsx`.
- `frontend/src/test/rulebook-status.test.ts`.

Changed:

- `RulebookPage.tsx`: now only resolves the context, the `?rule=` window and the admin action.
- `RulePacks.tsx`: read-only `PackOverview` + platform-admin `ReviewStateDialog` (with `advisory`).
- `enrich.ts`: `toRuleViews` (authority, sector, source, C3 status) without the catalogue type.
- `model.ts`: applicability labels from `rb.app.*`, localised list separator.
- `lib/api/data.ts` `fetchRulebook`: throws on error, returns DB rows only.
- `routes/_app/rules.tsx`: `rule` search param.
- `i18n/modules/rb.{ar,en}.json`: all rulebook strings (placeholder `_` removed).
- `i18n/ar.json`, `en.json`: deleted the now-unused `rulebook.*` (except `rulebook.loadError`, still used by
  `RulebookAdminPage`) and `rulebook2.*` keys.
- Tests: `rulebook-enrich.test.ts` rewritten for `toRuleViews`.

Removed:

- `frontend/src/features/rulebook/saudiRulesCatalog.ts` (6,888 lines). Its only consumers were the silent fallback in
  `fetchRulebook` and a type import in `enrich.ts`/`RulebookPage.tsx`; no tests, dynamic imports or other references.
  Its claims ("verified", "complete", "all Kingdom regulations") contradicted the database. The generator
  `scripts/gen-rules-data.mjs` (not RB-owned) now writes an orphan file: **cleanup wave should delete it**.

## Fixes after viewing the screenshots

- Public Arabic: the version label rendered reversed (`v2-2026.11`) in RTL; it is now wrapped in Unicode isolates.
- English: SA-* rules showed their code as title and requirement (the v0.1 rows store the code in `title_en` and
  `description_en`). A code used as an English value is now treated as missing, so the Arabic title/summary shows.
- Organisation: the rule groups now list the sector's authorities first, matching the coverage table.
- Organisation header: dropped the role badge (it needed a non-`rb` key and the account menu already shows the role).

## Coverage cross-check against `rulebook_coverage()` (isolated stack, 2026-11-29)

Client-side per-authority counts (`computeCoverage` over the 238 rows) equal the SQL function's counts:
GMEDIA 10 applied / 0 advisory / 5 not applied; MC 1/0/25; SDAIA 1/0/6; SAMA 0/25/39; CMA 0/20/17; REGA 0/0/19;
MT 0/0/7; SFDA 0/0/56. Totals: 12 applied (all illustrative), 45 advisory, 174 not yet applied; MOHU's 4 rules are
archived and SALEEM's 3 system checks are not coverage. The SQL result is long format per sector and a multi-sector
rule counts once per sector (SFDA sums to 80 across sectors for 56 rules), so **per-authority totals must not be
summed from SQL sector rows**; the rulebook computes them from distinct rules. The authority of a rule is its pack's
(else OTHER), exactly as in SQL.

## Notes for other streams

- **DB:** `rulebook_coverage()` picks the version by `status = 'published' order by published_at desc`; `fetchRulebook`
  picks `rulebook_versions.is_active = true`. Keep these the same version (or tell RB to switch). The frontend
  computes coverage client-side from the rows it shows, so it works with or without `rulebook_coverage()`.
- **Workspace wave:** `features/libraries/OverridesCard.tsx` is no longer rendered anywhere (it only ever listed
  regulatory rules, which the engine never overrides). Wire it to company (INT-*) rules or delete it.
- **WEB:** for coverage numbers on `/`, use `computeCoverage` + `effectiveStatus` (or `rulebook_coverage()` filtered
  to one sector) so the landing and the rulebook agree; never sum `rulebook_coverage()` rows across sectors.
- Shared vocabularies still read from `ar.json`: applicability value labels (`products.*`, `promo.*`) in `model.ts`.
