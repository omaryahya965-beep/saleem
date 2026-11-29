# CREATOR stream notes (individual / creator account, D249 pass)

**Status:** done for this pass (2026-11-29). Scope: owner override §4 and the creator parts of §9–§12.

## 1. What was wrong (before)

| Surface | Problem |
|---|---|
| Home | A polished version of the old layout: a hero card, a «how it works» box, a plain list and an allowance card that repeated «فحص الإعلانات» from the plan. Failed checks were shown as «تعذّر الفحص» with nothing to do about them; the «next step» just opened the ad. |
| History (`/promotions`) | A grid of cards, each with three buttons (open, fix, archive); filters without counts; no preview, no findings count. The past-clips audit (`/archive`) was unreachable from it. |
| SALEEM Fix | Four equal method cards (no recommendation), then a confirm step that showed the model name, token count and USD cost; the review was a 4-column table; «a human will review» (an enterprise idea) in the disclaimer. |
| Ask SALEEM | A form and one answer card; duplicate source rows (React key warnings); citations as plain «[n]» text. |
| AI Studio | A 7-item sidebar list beside a long form, the next button at the very bottom of the page, «human review» in the intro. |
| Settings | The personal card asked for the name a second time (profile name and workspace name were two fields on the same page). |
| Ad panel | «إعلانك» card that pointed to the regulatory coverage table «below». |
| `RegulatoryCoverage.tsx` | Heavy authority tables (coverage panel, coverage badges, the per-run 5-column table). |

## 2. The creator product (after)

One loop everywhere: **افحص → افهم النتيجة → صحّح → أعد الفحص** (`CreatorLoop`, shown on the home hero, the ad
panel, the Fix header and the empty state). Shared vocabulary in `features/personal/creator.tsx`:
`personalResult` (an ad's state in words), `adAction` (the one action that moves an ad forward: fix → `/fix`;
failed → re-check in place; never started → start in place; running → follow; clean → open), `useRecheck`
(retry / start / again through the existing `retry_submission` RPC and `analyze` function), `AdThumb`,
`ResultChip`, `findingsLine` (real counts of the latest run), `PlanSummary`, `useIsMobile`.

| Surface | Now |
|---|---|
| Home (`PersonalDashboard`) | A forest hero with the single primary action «افحص إعلاناً» (secondary: Studio) and the loop. One **next step** from real state: fix the ad that needs fixes, follow a running check, or **re-check a failed / never-started check in place**. «إعلاناتك»: up to 5 rows (preview, result chip, date, real findings count, row action). Side: plan summary (plan, checks used with «يتبقى n · يتجدد الرصيد <date>», AI allowances folded), Studio drafts (only if any), a door to Ask. Removed: «how it works» box, stats, the duplicated analysis allowance. |
| History (`PersonalLibrary`) | One list (not a card grid) with filter pills carrying real counts (all / need fixes / ready / awaiting check / archived) and search; each row: preview, result, version · kind · date, findings, row action, quiet archive icon. Ends with a door to «افحص مقاطعك القديمة» (`/archive`). |
| Past clips (`/archive`, `/archive/$id`) | One drop area (drag-and-drop now works), clips list with remove, the settings that apply to all clips folded into one summary line, one primary action; previous batches with their real outcome. Batch page: outcome in one sentence with icon, clip rows with rule codes, CSV. |
| SALEEM Fix | Header with the loop at «صحّح» and a stage sentence. Choose: the **recommended** AI fix first (what you get in three lines), other ways as a quiet list (video edit only for videos, upload an edited version, Studio replacement); beside it «ما وجده الفحص» (grouped findings, violations first, plain sentence + rule code). Setup: pick findings, optional instructions, «what should stay the same» folded. Confirm: plain sentence + allowance left; model / tokens / cost folded in «تفاصيل تقنية». Generating: calm progress card. Review: before/after side by side (suggestion editable), «what changed» and «how each finding was handled» as readable lists (no table), limitations folded, media editor unchanged, and a **save bar «احفظ وأعد الفحص»** (sticky on desktop, the shell's mobile action bar on phones). |
| Ask SALEEM (`AskPage`, both account types) | A conversation: suggested questions as cards, turns (question bubble, answer card), citations «[n]» rendered as small links to numbered **source cards** (identical sources merged, «4، 5»), retry on failure, «new conversation», a composer that stays at hand (Enter sends; in the mobile action bar on phones). Org behaviour unchanged (feature flag, OrgSelect, org-scoped answers). |
| AI Studio | Compact header with «الخطوة n من 7»; a segmented progress bar plus step pills (done steps checked, revisit any reachable step); on a fresh start three «what you'll get» tiles (script, voice, video); the steps' content is unchanged; back/next in a sticky bar (mobile: the shell's action bar). |
| Ad panel (`PersonalAdPanel`, inside FE's ad page) | One strip: a sentence on where the ad stands, the loop at the right stage, and the action that moves it forward (fix / re-check / download; download warns about unresolved findings and its «fix first» now opens Fix). |
| Settings (`PersonalSettingsPage`, new) | One calm page in four sections: you (one name, saved to both profile and personal workspace; email; Mawthooq licence; platforms), your plan (`PlanSummary` → `/billing`), preferences, your account (password, export, delete folded). **Needs FE wiring, see §4.** |

**Removed:** `features/personal/RegulatoryCoverage.tsx` (no longer used anywhere: FLOW dropped the run-coverage
table from the report) and `features/studio/StartChooser.tsx` (FLOW no longer renders it on `/new`); `me.nav.*`
(FE moved the shell labels to `work.shell.nav.*`) and the unused `me.home.*` keys.

Never invented: every number on these pages comes from `listPromotions`, `fetchVersionCards` (latest run's
findings), `my_usage`, `personal_ai_allowances`, `estimateJob().quota`, batches, drafts.

## 3. Demo

The individual demo's two seeded text ads were both «تعذّر الفحص» on the isolated stack (they are inserted queued
and never analysed; a sweep marks them failed). I re-checked them through the new in-place «أعد الفحص» on the
history page (deterministic test provider, no paid call): now «متجر ورد» needs fixes (1 violation, 2 warnings) and
«كريم لمى» has a manual-check warning, so the home, history, Fix and ad panel all show real states.
**Coordinator:** consider having `demo-seed.ts` trigger the analysis of the two personal ads (or seed finished
runs) so a fresh demo is not two failed checks.

## 4. Needs from other streams

- **FE (shell / settings):** `features/settings/SettingsPage.tsx` should render the creator settings page in
  personal mode, the same pattern as `DashboardPage` / `PromotionsListPage`:
  `if (picker.mode === "personal" && picker.personal.data) return <PersonalSettingsPage workspace={picker.personal.data} />;`
  (import from `@/features/personal/PersonalSettingsPage`). Until then the old org-style settings page (with its
  duplicate name card, `PersonalSettingsCard`) shows for individuals. `PersonalSettingsCard` stays exported for the
  org-mode page.
- **FE (shell):** nothing else; pages follow the shell contract (content inside `<Page>`, no own chrome; sticky
  page actions use `<MobileActionBar>` on phones). The home keeps a richer plan view (checks left + renewal date +
  AI allowances) beside the sidebar's compact plan card, as the contract allows. The Fix page no longer has a «back»
  link (top bar); it shows the ad's name as a small chip that opens the ad.
- **FLOW:** nothing; the creator pages link to `/new` (with `?promotion=` for «upload an edited version») and to
  the ad page / `/checks/$id`.
- **QA (when resumed):** `scripts/personal-walkthrough.mjs` still waits for `authority-coverage` / `run-coverage`
  and `start-upload` (removed by FLOW earlier). New test ids: `creator-loop`, `ad-action-fix`,
  `ad-action-recheck`, `personal-next-recheck`, `history-filter-<f>`, `history-archive-link`, `plan-manage`,
  `fix-issues`, `fix-text-start`, `fix-setup`, `fix-setup-next`, `fix-generate`, `fix-accept`, `studio-outputs`,
  `archive-drop`, `archive-start`, `personal-fix`, `personal-settings-name`. Kept: `personal-dashboard`,
  `personal-check`, `personal-create`, `personal-ask`, `personal-next`, `personal-recent`, `personal-allowance`,
  `personal-first-steps`, `personal-library`, `personal-ad-panel`, `personal-reanalyze`, `personal-download`,
  `download-warning`, `download-anyway`, `personal-advisory`, `personal-settings`, `personal-settings-save`,
  `fix-methods`, `fix-media-start`, `fix-replacement-start`, `fix-confirm`, `fix-review`, `studio`, `studio-next`
  (and every Studio step id), `ask-examples`, `ask-answer` (latest answer), `ask-send`, `ask-personal-scope`.

## 5. Files, commits, tests, screenshots

(filled in below as work lands)
