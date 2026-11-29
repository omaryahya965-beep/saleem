# FLOW stream notes (New Ad flow + results page, D249)

Owner instruction: `OWNER_REDESIGN_OVERRIDE.md` §2 and §3. Ownership: `POLISH_CONTRACTS.md` §9.

## New Ad flow (`/new`)

Rebuilt as a three-step composer (was a four-tab form):

| Step | What the user does |
|---|---|
| 1 · الإعلان / Your ad | picks the kind (video, image, text, PDF) as cards with a one-line spec; drops the file on a large upload area (formats, 25 MB, 90 s, 30 pages shown as chips; inline validation; real preview: image, video poster + duration, document card) or types the post text (character count); optional caption |
| 2 · التفاصيل / Details | individuals: «what is your relation to the ad» (three choice cards), platform chips, sector (the content category now follows the sector); organisations: workspace + campaign, then `ContextFields` (product, channels, communication type, audience…); disclosures (paid, AI, contract and Mawthooq licence only when relevant); optional name; category under «more options» for organisation users; pre-check notes (wizard conflicts) live |
| 3 · المراجعة والبدء / Review | the ad as it will be checked (thumbnail + facts, «edit» jumps to the step), notes, «what happens when you start», plan usage (`my_usage`; out-of-checks links to plans), consent, one primary action. While the browser prepares and uploads, an in-place «preparing your ad» stage list replaces the form, then `/checks/$id` takes over |

Kept: every `wizard.ts` rule (product-driven defaults, conflicts, one paid flag, channels → platform), new versions
(`?promotion=`), re-checks (`?parent=`), org/campaign params, partner uploads, draft recovery (old four-step drafts are
clamped), client limits (`lib/media`), server error codes (`quota_exceeded`, `clip_too_long`, `forbidden`,
`campaign_mismatch`, `promo.errors.*`, upload). Field errors are inline (`role=alert`) next to the field.

New pure helpers in `wizard.ts`: `STEPS` (3), `clampStep`, `personalCategory`, `stepErrors`.
New component: `features/submissions/UploadArea.tsx` (the page owns and revokes preview URLs, so the summary and
side preview keep showing the file).

The Studio entry is a slim link in the header (`data-testid=start-studio`); `features/studio/StartChooser.tsx`
(CREATOR) is no longer rendered on `/new`.

## Results page (ReportView inside the advertisement page, and `/checks/$id`)

Order on the page: verdict → light honesty notice (only when incomplete) → issues, most important first, with the ad
beside them → what next → «what was checked» (collapsed) → disclaimer.

- **Verdict**: plain headline per status, the summary sentence, violation / warning / passed chips, a meta line.
  Model id moved to «what was checked».
- **Issues** (`IssueList.tsx`, replaces `features/review/FindingsWorkspace` on this page): grouped claims ranked by
  severity, then verified evidence before unverified, then non-advisory, then time (`prioritize` in `model.ts`). Each
  card: title; **where it appeared** (speech / on-screen text / visuals / caption / page N / ad details, time chip,
  frame thumbnail, quote; «missing from the ad» for missing-required findings); **rule** (authority badge, short rule
  name, «view rule» deep link via REG's `ruleLinkProps(code, { version: run.rulebook_version_id })`, company INT-*
  rules → `companyRuleHref`, never public); **what to do** (fix, or the evidence requested); then the secondary
  marks (advisory, evidence status, draft rule, carried from version N) and a «details» disclosure (rule code, article,
  official source, source status, finding type, evidence policy, response history). Organisation review answers
  (`respond_finding`) and progress / filters / «next unanswered» are kept, in the card.
- **Where, in the ad**: the media column highlights quoted evidence in the post text and the caption (marks select
  the issue); timeline markers for video; PDF opens the checked document; transcript collapsible.
- **Next steps**: Fix with SALEEM (`/promotions/$id/fix`), upload the corrected version, and for organisations a
  pointer to the review step at the top of the page; compliance log on standalone reports. Only for people who may
  change the ad (`canChangeAd`).
- **Honesty, light**: `HonestyNotice` (one note under the verdict: partial coverage with the modalities, rules not
  evaluated / needing human review / unverifiable, relevant authorities without approved rules, sector mismatch);
  «what was checked» (`RuleOutcomes`, collapsed): outcome counts (not_evaluated and needs_human_review never counted
  as passed), content read, authorities considered (chips), per-outcome rule lists (rule links), packs, company
  policies, draft-rules note, date / rulebook / model. The reviewer checklist sits under the issues (actionable).
- **Removed**: the «التغطية التنظيمية لهذا الفحص» table (`RunCoverageTable`, `coverageRun.*` no longer rendered on
  the report) and the always-visible «القواعد التي فُحص بها الإعلان ولماذا» block (engine title now «ما الذي فُحص»).
- **Processing**: a progress ring, the real stages with labels per content kind (no «transcribing speech» for an
  image), elapsed time, cancel. Failure: red ring, the stored reason, the stage where it stopped, «does not count
  against your allowance», automatic retry for transient provider errors, manual retry, start over.

## For other streams

- **FE**: `features/review/FindingsWorkspace.tsx` is no longer used by the report (its logic now lives in
  `features/reports/IssueList.tsx` + `workspace.ts`). `WorkspaceContext` is exported from `features/reports/workspace.ts`
  too (structurally identical); `PromotionPage` needs no change. FindingsWorkspace can be deleted by FE when convenient.
  The «advisory» line under the analysis tab in `PromotionPage` (`data-testid=advisory`) now duplicates the report's
  disclaimer; FE may drop it.
- **CREATOR**: `RunCoverageTable` (features/personal/RegulatoryCoverage.tsx) is no longer rendered by the report.
  `StartChooser` is no longer rendered on `/new`.
- **QA** (when resumed): `e2e/signed-in.spec.ts` «new advertisement wizard…» clicks «Next» four times; the flow now
  has three steps (content → details → review) and the button names are «التالي: التفاصيل» / «Next: details» and
  «التالي: المراجعة» / «Next: review» (`data-testid=wizard-next`). Content kinds are still `role=radio`.
- **REG**: helpers used as documented; nothing missing.

## Tests

See the final report / commits for results.
