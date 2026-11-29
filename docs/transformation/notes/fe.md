# FE stream notes (product design and frontend)

**Status:** in progress (2026-11-29, D249 pass: FE = organisation account + app shell for both account types).

The owner's mandate supersedes D219/D221: redesign both signed-in experiences so they are simple, direct and
Arabic-first, and fast for a first-time visitor or investor. Logo, palette and fonts stay.

## 0. Shell contract (D249 pass, for CREATOR, FLOW, ENTRY, REG): build pages to this

The FE stream owns the signed-in frame for both account types (`components/layout/**`, `components/ui/**`).
Pages never render their own chrome; they render content inside `<Page>`.

### Frame

| Viewport | Frame |
|---|---|
| Desktop (≥ 768 px) | A **full-height sidebar** on the start side holds, top to bottom: the logo, the **workspace card** (workspace name and your role; click to switch workspace or, in a demo, switch demo role in one click), the **primary action** button, the navigation, and a footer (personal: the plan-and-usage card plus settings). A **slim top bar** sits above the content only: on the start side a **back link** («→ إعلاناتي») whenever the path is deeper than its nav entry (`/promotions/$id`, `/checks/$id`, `/org/$id/…`), else the section name; on the end side the demo chip, language, notifications and the account menu. |
| Mobile (< 768 px) | Top bar: logo mark, workspace pill, notifications, account. Bottom bar: four destinations with the **primary action as a raised centre button**, plus «القائمة», which opens a drawer holding the whole sidebar (workspace card, navigation, plan card). A page's sticky action goes in `<MobileActionBar>` (above the bottom bar). |

### Navigation per account type

**Personal workspace (creator shell; no enterprise concept anywhere):**

| Slot | Entry | Route |
|---|---|---|
| primary button | افحص إعلاناً | `/new` |
| nav | الرئيسية | `/dashboard` |
| nav | إعلاناتي | `/promotions` (also active on `/checks/*`, `/archive`) |
| nav | استوديو سَليم | `/studio` |
| nav | اسأل سَليم | `/ask` |
| nav | دليل القواعد | `/rules` |
| footer | plan card: plan name + checks-this-month meter (real `my_subscription().usage.analysis`) | `/billing` |
| footer | الإعدادات | `/settings` |

Fix opens from a result (no nav entry). The shell's labels now live in i18n `work.shell.nav.*` (FE); `me.nav.*` is no
longer read by the shell (CREATOR may delete it).

**Organisation (business shell):** entries still come only from `PAGE_ROLES`/`canSeePage` (no permission change).

| Group | Entries (shown only where the role may see them) |
|---|---|
| primary button | إعلان جديد (`create_promotion` roles: owner, admin, creator) |
| work (no heading) | الرئيسية · الإعلانات · المراجعات (with a live count of what waits for you) |
| المراجع | دليل القواعد · سياسات الشركة · الادعاءات المعتمدة · الإفصاحات · المنتجات · اسأل سَليم |
| المتابعة | التحليلات · سجل التدقيق |
| المؤسسة | الفريق · الأدوار والصلاحيات · الإعدادات (`/features`) · الاشتراك والفوترة (`/billing`) |

Per role: owner/admin everything; compliance lead = work (no new) + references + tracking; reviewer = work +
rules/claims/disclaimers/products/ask; legal = work + rules + ask; creator = work (with new) + references (no company
policies); viewer = work (no new, no reviews) + references + tracking + team/roles (read-only); external uploader and
external reviewer = home + ads only. Secondary groups fold; the one holding the current page always opens.

### Page conventions

1. Wrap content in `<Page>` (`@/components/ui`): default 1200 px, `narrow` 880 px (forms, settings, single
   documents), `wide` 1600 px (review workspaces). Do not add your own outer padding.
2. Start with **one** `<PageHeader title description? actions? eyebrow?>`; it renders the page's only `<h1>`. The
   shell renders no h1.
3. **Primary action:** one primary `Button` in `PageHeader.actions`; others `variant="secondary"`/`ghost`. If it must
   stay reachable on a phone while scrolling, also put it in `<MobileActionBar>` (`@/components/layout/SiteShell`).
   Do not repeat the sidebar's primary action («افحص إعلاناً» / «إعلان جديد») as a page button unless the page is
   about starting one (e.g. an empty list).
4. **Back navigation is the shell's:** do not render a «رجوع / العودة إلى…» link at the top of a page nested under a nav
   entry; the top bar shows it, and it works from deep links. In-flow «previous step» buttons are fine.
5. **Title:** the browser tab title comes from the active nav entry. A detail page may call `usePageTitle(title)`
   (`@/components/layout/pageMeta`) to show e.g. the ad's name.
6. Stable test ids: `app-sidebar`, `nav-<key>`, `nav-new`, `nav-menu`, `workspace-switcher`, `switch-demo-<persona>`,
   `account-menu`, `account-menu-content`.

## 1. Evaluation of the current state (before)

| Surface | Problem |
|---|---|
| Personal home | Seven blocks compete: hero, a 3-step explainer, three tool cards, a 4-tile statistics row, the recent list, a "next step" panel, the allowance card, and three mini lists (corrections, drafts, videos). The primary action is there, but it is buried in decoration. Steps are repeated in the empty state. |
| Organisation home | Five stacked blocks repeat the same information: the RoleHome shortcut card (duplicates the sidebar), RoleWorkload (an 8-tile number wall plus lists), WorkSummary (a second row of counts), MyPartnerLinks, and the legacy checks list (duplicates the ads list). There is no single "what do I do now". |
| Sidebar | Up to 16 entries in 4 headed groups. Ask SALEEM sits alone in a "help" group. Internal wording ("طابور المراجعة", "الميزات"). The personal nav hides the Studio inside "new ad" and has no settings entry. |
| Workspace switching | Hidden in the account menu. There is no quick way to change demo role: sign out, then the login page, then the picker. |
| Demo picker | Two clicks minimum (choose an audience, then a role). The organisation roles stay hidden until the audience is chosen. |

## 2. Information architecture (after)

### Navigation

**Individual** (personal workspace), three short groups:

| Group | Entries |
|---|---|
| (top, primary button) | **افحص إعلاناً** → `/new` |
| مساحتي | الرئيسية · إعلاناتي ونتائجها (`/promotions`: history plus reports) |
| أدوات سَليم | استوديو سَليم · اسأل سَليم |
| الحساب | دليل القواعد · خطتي والاستخدام (`/billing`) · الإعدادات |

Fix stays contextual: it opens from each result and from the home's "next step" when an ad needs fixes. There is no
review, team, roles, company rules, audit or analytics entry.

**Organisation.** The entries still come from the permission matrix (`PAGE_ROLES`), with no permission change. The
role's main action is a primary button at the top; the rest is grouped:

| Group | Entries |
|---|---|
| (top button) | **إعلان جديد** (only roles with `create_promotion`) |
| العمل | الرئيسية · الإعلانات · المراجعات |
| الامتثال | الأنظمة واللوائح · سياسات الشركة · الادعاءات المعتمدة · الإفصاحات · المنتجات · اسأل سَليم |
| إدارة المؤسسة | الفريق · الأدوار والصلاحيات · ميزات المؤسسة · الاشتراك · التحليلات · سجل التدقيق |

- The secondary groups ("الامتثال", "إدارة المؤسسة") are collapsible.
- They open automatically when they hold the active page or when they are the role's own job: governance for
  owner/admin, compliance for the compliance lead.
- They are remembered per browser.

**Header.**

- The brand.
- A **workspace switcher pill**: the active workspace name and your role. It replaces the switcher buried in the
  account menu.
- For demo sessions, the same menu offers **switch demo role**: a one-click sign-in as any of the nine roles or the
  individual, without going back to the login page.
- The demo chip, language, notifications and the account menu (settings, terms, sign out).

**Mobile.**

- The bottom bar has four destinations plus "القائمة".
- Individual: home, my ads, check, studio.
- Organisation: home, new ad or reviews, ads, regulations (in that order of availability).

### Personal home

1. A greeting and one line: "افحص إعلانك قبل النشر". This is followed by one large check card (upload → `/new`).
   The secondary actions are two quiet links: Studio and Ask.
2. A "next step" sentence from real state: fix the ad that needs fixes, view the running check, finish an unchecked
   ad. It is shown only when relevant.
3. **Your latest ads**: up to 5, each with a real preview, its status and a finding count. There is a link to all.
   If there are none, the first-check explainer is shown (steps only here).
4. **Your plan**: a compact usage card (checks, Fix, Studio, Ask; real allowances) with a link to `/billing`.
5. **Continue**: Studio drafts, only if any exist.

**Removed:** the hero 3-step explainer (kept only in the empty state), the statistics tiles, the three tool cards,
and the corrections and videos mini lists (each is reachable from its ad).

### Organisation home: one design for all nine roles

1. **Header.** The organisation name, "دورك: <role>" and the role's one-line description (the viewer also sees a
   "للاطلاع فقط" badge). There is no button: the role's main action is the button at the top of the sidebar and in
   the mobile bar ("إعلان جديد" for roles that create; reviewers and legal start from the list, whose "كل
   المراجعات" link opens the queue). A first version had a header button, but the screenshots showed it duplicating
   the sidebar button and the list link, so it was removed.

2. **"Needs your attention"**: one prioritised task list, computed from the role's real data (`roleAgenda`, pure and
   unit-tested). Each row shows the ad, the reason and the deadline, with a direct link. Small count filters for the
   role's categories sit above the list (operational counts, not a statistics wall). The empty state says what to do
   next.

   | Role | What the list holds |
   |---|---|
   | owner / admin / compliance lead | unassigned, overdue, escalated, awaiting decision |
   | reviewer | assigned to me, resubmitted, conditions to verify, overdue |
   | legal | referred to me |
   | creator / external uploader | changes requested, conditions, drafts not submitted |
   | viewer | recent decisions (read-only) |
   | external reviewer | shared ads (read-only explanation) |

3. **Side block** (one block, never a copy of the sidebar):
   - owner / admin / compliance lead / viewer: open cases per member (`workspace_overview`);
   - reviewer / legal: the organisation's latest ads (when the list is empty they still see the context; a reviewer
     is also told how many ads await assignment);
   - creator / external uploader: latest decisions on my ads (hidden when there are none). The uploader also gets the
     partner-link card, which carries its submit action.

**Removed:** the RoleHome shortcut card (duplicated the sidebar), the WorkSummary counts (duplicated the tiles), the
8-tile number wall, the legacy checks list (duplicated the ads list), and the in-card organisation selector (replaced
by the header switcher).

### Demo entry

- The login demo picker opens with the organisation roles already listed (`?demo=individual` still preselects the
  individual).
- The four recommended roles come first, and "more roles" reveals the other five. All test ids are unchanged.
- The header switcher lets a demo session change role in one click.

## 3. Public website

The 2026-11-29 redesign (`notes/web.md`) is kept. This pass reviews it in the browser for repetition and technical
copy. Fixes are recorded below.

## 4. Changes needed in other streams' files

- **CREATOR:** `me.nav.*` (i18n `me`) is no longer read by the shell (labels moved to `work.shell.nav.*`); delete
  it when convenient. The sidebar's foot now shows the plan-and-usage card (plan name + checks this month, link to
  `/billing`), so the personal home does not need its own compact plan card (a richer usage view is fine). Drop
  any «back to my ads» link at the top of `/checks/$id` and `/promotions/$id/fix`: the top bar shows it.
- **FLOW:** `/new` is the primary button of both sidebars and the raised centre button of the mobile bar; the page
  needs no extra «back» link at the top. Results under `/checks/$id` get the top bar's «العودة إلى إعلاناتي».
- **ENTRY:** `/billing` is reached from the creator plan card and from «الاشتراك والفوترة» (owner/admin). The
  org home shows the plan, seats and checks this month (owner/admin) and links to `/billing`. Demo login test ids
  (`demo-open`, `demo-enter-<role>`) are used by `scripts/check-demo-personas.mjs`; keep them or tell QA.
- **REG:** the Rules page is «دليل القواعد» in both sidebars (`/rules`, icon book). Nothing else needed.
- **Coordinator:** none so far.

## 5. Done / files / commits / tests (D249 pass)

| Surface | What changed (why) |
|---|---|
| Shell, both account types | Full-height sidebar with the logo and a **workspace card** (workspace + role; switching and one-click demo-role switching from it), the role's primary action on top, then the list; slim top bar over the content with an automatic **back link** for nested pages (deep links work) or the section name; tab title from the nav entry (`usePageTitle` for detail pages). **Two identities:** the creator shell is a light panel with a green «افحص إعلاناً», a flat list and a plan-and-usage card; the business shell is a forest panel (brand dark) with a gold «إعلان جديد», the daily work without a heading and foldable «المراجع», «المتابعة», «المؤسسة» groups. A live count beside «المراجعات» (reviewer: assigned open; legal: referrals; managers: unassigned). Mobile: top bar with the workspace pill, bottom bar with the primary action as a raised centre button, drawer = whole sidebar. |
| Org home (9 roles) | Greeting + role chip + what the role does; the role's kinds of work as **counters that filter** the list; the prioritised «needs your attention» list (reason, status, submitted, deadline); a side column: **pipeline by stage** (server counts; each stage opens the filtered list), open cases per member with bars, and **plan + seats + checks this month** for owner/admin. Makers get their own pipeline and latest decisions; reviewers/legal the latest ads; external reviewer the read-only explanation. |
| Team (`/org/$id`) | «الفريق»: one primary action «دعوة عضو» (dialog with role description, seats left, link + copy after creation), **«x من y مقاعد مستخدمة» card** from `my_subscription().entitlements` (members + open invitations; partners never), invite disabled when full (partner roles still allowed), members-by-role chips that filter, search when > 6 members, confirm before removing. Removed: the overview tab (the home has it), the pre-v2 checks list, the settings tab and the duplicate «فحص جديد» button. Campaign form collapsed behind «حملة جديدة». |
| Org settings (`/features`) | «إعدادات المؤسسة»: one sectioned page (section list on the side): General (sector, brand names; moved from the team page), the feature groups, then related administration (team, roles, company policies, billing). Plan-gated toggles (risk acceptance, company policies) stay hidden when the plan lacks them (D247). |
| Review queue (`/queue`) | A work inbox: underline tabs with counts, one row per ad **sorted by urgency** (overdue, nearest deadline, oldest), columns ad (product · campaign · version, resubmitted/escalated badges), submitted by, findings, deadline (overdue in red), assignee with inline assign for managers. Replaces the grid of eight-field cards. |
| Ad workspace | Tab title is the ad's name. |

Commits: `8890a77` (previous session's pending home edit), `899fc9d` (shell contract), `aa4e8c0` (shell + org home),
`36528ef` (team + settings), then the queue commit.

Tests: `src/test/nav-model.test.ts` 19/19 (updated deliberately: new group order «tracking», personal footer group,
mobile model with the raised action, back-link sections), `src/test/org-pipeline.test.ts` 2/2. `tsc --noEmit` clean
for FE files (remaining errors were in CREATOR's in-progress `features/fix/FixPage.tsx`).
