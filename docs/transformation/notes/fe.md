# FE stream notes (product design and frontend)

**Status:** in progress (2026-11-29).

The owner's mandate supersedes D219/D221: redesign both signed-in experiences so they are simple, direct and
Arabic-first, and fast for a first-time visitor or investor. Logo, palette and fonts stay.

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

## 4. Changes needed in coordinator-owned files

(filled in as work progresses)

## 5. Done / files / commits / tests

(filled in as work progresses)
