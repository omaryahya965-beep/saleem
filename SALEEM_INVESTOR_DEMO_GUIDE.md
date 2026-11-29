# SALEEM investor demo guide

**Length:** about 15–20 minutes.

**The story:**

1. In Saudi Arabia, publishing a non-compliant ad has real consequences.
2. SALEEM checks an ad *before* it goes out.
3. It shows exactly what is wrong and where, helps fix it, and runs the company's approval workflow.
4. It earns money through subscriptions.

## 0. Before the meeting

**Environment.** Use a build where the transformation migrations are applied, so plans, coverage and billing work:

- the isolated stack;
- or the development or hosted database after the owner-approved release (see SALEEM_FINAL_TRANSFORMATION_REPORT.md
  §32).

To run it locally on the isolated stack:

```bash
ISO_TEST_PROVIDER=1 node scripts/isolated-stack.mjs start
ISO_TEST_PROVIDER=1 node scripts/isolated-stack.mjs reset
DEMO_ANALYZE=1 ISO_TEST_PROVIDER=1 node scripts/isolated-stack.mjs run -- npm run demo:seed
node scripts/isolated-stack.mjs run -- node scripts/vite-iso.mjs 3200      # http://localhost:3200
```

**Real AI.** The isolated stack uses the deterministic test engine. It makes no AI calls, so findings come only from
the deterministic checks. To show real Gemini analysis, use an environment with `GEMINI_API_KEY` set (and optionally
`OPENAI_API_KEY` for the fallback), with an approved budget. The demo daily AI cap (`DEMO_AI_DAILY_LIMIT`) protects
spend.

### Local review guide (redesign pass D249)

With the isolated stack and the preview running (`http://localhost:3200`). One-click demo: on `/login`, choose
«أنا صانع محتوى أو فرد» (individual) or «أنا شركة أو فريق» (company, then a role).

| What to review | URL / how |
|---|---|
| Home | http://localhost:3200/ |
| Individuals / Business | http://localhost:3200/individuals · http://localhost:3200/business |
| Pricing (individual and business plans, monthly/yearly) | http://localhost:3200/pricing · http://localhost:3200/pricing?audience=business |
| Free vs paid CTA behaviour | on `/pricing`: «ابدأ مجاناً» → `/login?demo=individual`; «اشترك في …» → `/signup?plan=…` then `/billing?plan=…` |
| Login (redesigned) | http://localhost:3200/login |
| Individual demo entry | http://localhost:3200/login?demo=individual → «ادخل العرض الفردي» |
| Company demo entry (9 roles) | http://localhost:3200/login?demo=organization → pick a role |
| Rules page (public) | http://localhost:3200/rules |
| A specific rule, opened directly | http://localhost:3200/rules/MAW-01 · http://localhost:3200/rules/SAMA-ADV-01 |
| Individual and organisation rulebooks | `/rules` while signed in as the individual demo, then as a company role |
| Individual dashboard | `/dashboard` as the individual demo |
| New Ad flow (redesigned, 3 steps) | http://localhost:3200/new (signed in) |
| Results page (redesigned) | as a company role: «الإعلانات» → «تمويل سليم — عرض الصيف»; as the individual: check an ad, then open it |
| Sample report (public) | http://localhost:3200/sample |
| Organisation dashboard and role homes | `/dashboard` as owner, compliance lead, reviewer, legal, marketer, partner, external reviewer, viewer |
| Team (seats x / y, invite) | «الفريق» in the business sidebar (owner/admin) |
| Review queue | http://localhost:3200/queue (reviewer, compliance lead) |
| Billing and simulated checkout | http://localhost:3200/billing (individual, or owner/admin) |

**Test mode vs real AI:** the preview normally runs the deterministic test engine (no AI calls, no cost): findings
come from SALEEM's deterministic checks only, and video speech is **not** transcribed in that mode. Real Gemini /
OpenAI analysis needs the stack restarted with `ISO_ALLOW_REAL_AI=1` (see `SALEEM_LIVE_AI_VERIFICATION.md`).

**Rehearse once:**

- log in as the individual demo and as the owner;
- open the sample report;
- open `/pricing` and `/billing`.

## 1. The public website (2 min) — `/`

- **Hero.** Point at "check before you publish" and the **one-click demo**: no registration.
- **How it works.** Three steps: upload, SALEEM checks against the regulations, correct and publish.
- **Who it's for.** Individuals and creators vs companies and agencies.
- **"What SALEEM applies today".** This is live data from the rule engine, by authority: applied, **advisory**
  (checked, never presented as a legal verdict) and not yet activated. Say it plainly: *"We show coverage honestly.
  The financial rules from SAMA and CMA run in advisory mode until a legal review approves them."*
- **Pricing teaser,** then `/pricing`.

## 2. The value in 60 seconds — `/sample`

Open the sample report (the fictional Nada Cream ad). Show:

- a finding with its **evidence**: the quoted words, the timestamp, and the frame;
- the **rule** it relates to and the official source;
- the **suggested correction**.

Then the second version passing the issues that were fixed.

## 3. Individual account (4 min)

Go to `/login` → "جرّب العرض" → **Individuals and creators**. One click gives a private, per-session workspace.

1. **Home:** the main action is to check an ad. Sample ads already exist.
2. **New ad** (`/new`): upload or paste text, pick the sector. SALEEM considers every authority automatically.
3. **Report:**
   - the overall outcome;
   - each issue with: what, where (time or frame), why, which rule, how to fix;
   - badges:
     - "Evidence found in the ad" — the quote was verified against the ad;
     - "Advisory";
     - "Needs human review";
   - the "rules not evaluated" list, which shows SALEEM never pretends an unchecked rule passed.
4. **SALEEM Fix / Studio** (optional): correction suggestions and a new version, then re-check.
5. **Rulebook** (`/rules`): creator requirements first (disclosure, Mawthooq, AI disclosure, claims), each with its
   real status.
6. **My plan and usage** (`/billing`):
   - the Creator plan and monthly usage;
   - choose **Pro** → order summary (229 + 15% VAT = 263.35 SAR) → **Confirm (simulated payment)**;
   - the plan changes at once and a **simulated invoice** appears in the history.

   Say: *"This is a working subscription flow. Payment is simulated: no card, no charge."*

## 4. Organisation workflow (6 min)

Log out → "جرّب العرض" → **Companies and organisations** → **Owner** (the demo bank, «بنك سليم التجريبي»).

1. **Dashboard:** titled by the organisation. It shows what needs attention: the review queue, assignments and
   deadlines. Every number is real data.
2. **Advertisements:** a financing ad with versions and their analysis.
3. **Switch roles** (log out, pick another persona). The same organisation looks different per role:
   - **Marketer (creator):** creates ads, responds to findings, uses Fix; has no approval rights.
   - **Compliance reviewer:** the review queue, responses to each finding, approve or request changes.
   - **Compliance lead:** assigns reviewers, sees analytics.
   - **Legal:** sees only the cases escalated to legal.
   - **Viewer / auditor:** read-only plus the audit log.
   - **External partner / reviewer:** only their own ads.
4. **Approval:** as the reviewer, open the ad. Advisory findings must be acknowledged before approval. The decision is
   sealed into a hash-chained, verifiable log (`/checks/<id>/log` → `/verify/<id>`).
5. **Company rules:** internal policies checked alongside the regulations.
6. **Plan and usage** (owner/admin only): Business plan, team seats, usage per capability, the option to change plan.

## 5. Business model (2 min)

On `/pricing`:

- **Individuals:** Free, Creator **59** SAR/month, Pro 149 SAR/month (yearly: 590 / 1,490).
- **Businesses:** Team 799 SAR/month (5 seats, review workflow, company policies), Business 2,490 SAR/month
  (20 seats, API and webhooks, analytics), Enterprise by contract.
- **Buttons behave by plan type:** Free → the login / individual demo entry; paid plans → sign-up keeping the plan,
  then the order summary and the simulated checkout on `/billing` (signed in: straight to the order summary);
  Enterprise → the contract panel.
- **Margins:** AI cost is a small share of price (SALEEM_BUSINESS_MODEL.md §4). These are **assumptions** to be
  validated with pilot customers.

## 6. What to say, and what not to claim

**Say:**

- "Arabic-first: Saudi dialect transcription, on-screen Arabic text, RTL product."
- "Every finding shows its evidence; when the AI's quote can't be found in the ad, SALEEM downgrades it and asks a
  human."
- "Gemini is the primary AI, with automatic fallback to a second Gemini model and to OpenAI. Usage is metered and
  capped."
- "The governance trail is tamper-evident."

**Do not claim:**

- Any accuracy percentage. No model accuracy has been measured on real ads yet.
- Regulator approval or endorsement. SALEEM is not a regulator.
- That the financial or tourism rules are legally verified. They are advisory or not activated.
- Customers, partners or revenue. There are none yet.
- Real payments. All billing is simulated.

## 7. If something goes wrong

| Symptom | What to do |
|---|---|
| Analysis shows "temporarily unavailable" | The provider is overloaded. The page retries automatically (D228). Switch to the sample report meanwhile. |
| "Demo daily limit reached" | The shared demo AI cap is reached. Use the pre-analysed sample ads and the sample report. |
| Plans fail to load on `/pricing` | The database lacks the subscription migration: wrong environment (see §0). |
