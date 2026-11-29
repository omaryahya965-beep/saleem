# SALEEM V2 — Comprehensive Product Upgrade, UI/UX Redesign, Workflow Improvements, AI Advertisement Correction, and Security Validation

## 1. Project Context

You are working on SALEEM (سَليم), an Arabic-first AI-powered advertising compliance, regulatory review, and advertisement approval platform designed for organizations operating in Saudi Arabia.

Repository:

https://github.com/omaryahya965-beep/saleem

Working branch:

`integrate/pr-1-gemini`

SALEEM has evolved beyond a simple AI advertisement checker into an organizational compliance platform supporting:

- AI-powered video, image, text, and advertisement analysis.
- Arabic transcription with timestamps.
- Regulatory rule applicability.
- Evidence-based compliance findings.
- Human compliance reviews.
- Advertisement approval workflows.
- Advertisement version management.
- Comparison between versions.
- Organization-specific policies.
- Product management.
- Campaign management.
- External advertising partners.
- Nine organizational roles.
- Role-based access control.
- Legal escalations.
- Conditional approvals.
- Risk acceptance.
- Decision integrity and audit trails.
- Organization-level analytics.

We have completed extensive manual testing of the current implementation using a fictional cosmetic advertisement called **Nada Cream — كريم ندى**.

During this testing, we identified 122 improvements, including functional bugs, usability issues, missing workflows, duplicated interfaces, access-control concerns, and opportunities to significantly improve the product.

Your task is to implement all the consolidated requirements below.

This is a comprehensive product upgrade, not a superficial visual redesign.

---

# 2. Mandatory Engineering Rules

Before making changes:

1. Read `CLAUDE.md`, project documentation, architectural decisions, RBAC documentation, database migrations, frontend structure, and backend implementation.
2. Inspect the current branch and working tree.
3. Understand the existing permission model and all advertisement state transitions.
4. Identify reusable components and existing implementations before writing replacements.
5. Establish a baseline by running the existing automated tests.
6. Create a structured implementation checklist covering every requirement in this document.

Important restrictions:

- Work on `integrate/pr-1-gemini` only.
- Do not merge into `master`.
- Do not modify the hosted production database.
- Do not deploy to production or Vercel.
- Do not change production environment variables.
- Do not remove existing functionality merely to simplify implementation.
- Do not discard existing advertisement versions, decisions, findings, comments, or audit records.
- Do not rewrite historical database migrations. Create new migrations when required.
- Do not hardcode permissions based on demo email addresses.
- Do not expose credentials, service-role keys, API keys, or private partner tokens.
- Do not introduce fake AI analysis results.
- Do not activate paid services, purchase credits, or incur paid API charges without explicit authorization.
- Preserve the attribution and history of existing contributors.
- Maintain Arabic and English localization.
- Maintain proper RTL and LTR support.
- Preserve compatibility with existing advertisements and organizations.

All security-sensitive operations must be enforced by the backend and database, not merely by hiding frontend buttons.

Use secure, maintainable, reusable production-quality code.

---

# 3. Overall Design Direction

Redesign SALEEM as a modern, professional enterprise compliance SaaS platform.

The interface should feel like a specialized workspace for marketing teams, compliance professionals, legal departments, external advertising agencies, and organizational administrators.

The current interface has several problems:

- Excessive unused space.
- Very narrow content containers on desktop.
- Large sections containing repeated information.
- Inconsistent button placement.
- Important decisions hidden inside comments or audit logs.
- Difficult-to-read Arabic text comparisons.
- Small text and weak visual hierarchy.
- Too many actions displayed without clear prioritization.
- Similar pages that do not sufficiently adapt to different roles.
- Unclear next steps after workflow transitions.
- Repeated form elements and settings.

Create a coherent design system that includes:

- Professional typography.
- Consistent spacing.
- Clear visual hierarchy.
- Organized cards and panels.
- Accessible forms.
- Consistent status indicators.
- Meaningful icons.
- Clearly differentiated primary and secondary actions.
- Responsive layouts.
- Accessible keyboard navigation.
- Proper loading, error, empty, and success states.
- Excellent Arabic RTL support.
- Full English LTR support.

Preserve and improve SALEEM's existing identity, logo, green color palette, and Arabic branding.

Do not simply change colors, margins, font sizes, or border radiuses. Reconsider the structure and usability of the major pages.

---

# 4. Dynamic Product Management

The existing product creation form is heavily focused on financial products, even when the organization needs to create a cosmetic, tourism, retail, or other non-financial product.

Redesign the product management system to support multiple industries.

## 4.1 Supported sectors

Preserve all existing financial sectors and introduce extensible support for:

- Banking.
- Financing companies.
- Payments and fintech.
- Capital markets.
- Insurance.
- Cosmetics and personal care.
- Food and beverages.
- Health and supplements.
- Tourism and hospitality.
- E-commerce.
- Retail.
- Other industries.

Use a maintainable sector and product-type model that can be extended without rebuilding the entire form.

## 4.2 Dynamic product forms

Render product fields according to the selected sector and product type.

For financial products, preserve relevant fields including:

- Annual percentage rate.
- Fixed or variable rate.
- Financing duration.
- Required fees.
- Eligibility requirements.
- Target audience.
- Applicable financial regulator.
- Sharia-related information where relevant.

For cosmetic products, support appropriate fields such as:

- Product category.
- Ingredients.
- Intended use.
- Usage instructions.
- Warnings and precautions.
- Supporting evidence for advertised claims.
- Applicable regulatory classification.

For tourism products, support fields such as:

- Destination.
- Trip or experience duration.
- Pricing.
- Booking conditions.
- Cancellation terms.
- Included and excluded services.

For retail and e-commerce products, support:

- Product specifications.
- Price.
- Warranty.
- Availability.
- Relevant conditions.

Do not display irrelevant financial fields for cosmetic or other non-financial products.

Do not require fictional values simply to satisfy unrelated validation requirements.

## 4.3 Regulatory context validation

Ensure that:

- Product sector, organization sector, communication type, publication method, content category, and channels are considered separately.
- An organization operating in the financial sector can still create and analyze non-financial advertisements where permitted.
- The organization's sector alone does not automatically make every advertisement subject to financial advertising rules.
- Conflicts between selected product metadata and actual advertisement content are identified and explained.
- Users can correct conflicting context before spending an additional AI analysis request.

Preserve existing products and migrate their data safely.

---

# 5. Regulatory Analysis Engine Improvements

## 5.1 Eliminate duplicated findings

During the Nada Cream test, the rule `COM-01` appeared five times, including repeated evidence from:

- Spoken words.
- On-screen text.
- Multiple video frames.
- Advertisement captions.

Repeated evidence of the same underlying claim should not appear as multiple independent regulatory violations.

Implement semantic finding grouping.

Each consolidated finding should contain:

- A clear title.
- The associated regulatory rule.
- The underlying problematic claim.
- All relevant evidence.
- Evidence source types.
- Video timestamps.
- Relevant frame thumbnails.
- Severity.
- Confidence or verification status.
- Suggested corrective action.
- Human review status.

Do not merge genuinely different claims merely because they reference the same rule.

For example:

- Guaranteed results.
- Complete pigmentation removal within three days.
- Guaranteed absence of side effects.

These may represent distinct claims, while repeated appearances of the same guarantee should be grouped.

Preserve raw findings and evidence for auditability and compatibility with existing decisions.

Make grouping stable enough to support reliable comparisons across advertisement versions.

## 5.2 Correct regulatory applicability

Review how Mawthooq-related rules are applied.

During testing, `MAW-03` and `MAW-04` appeared even though the advertisement was configured as a general commercial advertisement published through the organization's own channels.

Do not assume that the same licensing and written-agreement requirements apply identically to:

- An organization's official advertising account.
- An independent content creator.
- A paid influencer.
- An advertising agency.
- An external partner.
- A sponsored collaboration.

Review current official Saudi regulatory sources and document the actual applicability conditions.

Do not invent legal requirements.

Where official interpretation is uncertain:

- Mark the rule as requiring legal confirmation.
- Preserve the evidence.
- Explain the uncertainty.
- Avoid presenting an unverified interpretation as an established violation.

## 5.3 Sector-specific rule coverage

Audit the existing coverage for:

- Cosmetics.
- Food and beverages.
- Health and supplements.
- Tourism.
- E-commerce.
- Financial products.

Add verified regulatory rules where authoritative sources support them.

In particular, investigate relevant Saudi Food and Drug Authority requirements for cosmetic advertising.

Every new regulatory rule must include:

- Official source.
- Regulatory authority.
- Rule reference.
- Applicable sectors.
- Applicable communication types.
- Applicability conditions.
- Relevant exclusions.
- Effective date or version where available.
- Verification status.
- Review requirements.

Do not automatically activate unverified regulatory rules as binding production violations.

## 5.4 Rule applicability reporting

Distinguish clearly between:

- Enabled regulatory packages.
- Packages evaluated for the advertisement.
- Packages with applicable rules.
- Excluded rules.
- Rules that could not be verified.
- Rules that passed.
- Rules that generated findings.

For example, a SAMA package may be enabled by the organization while all 30 of its rules are excluded for a cosmetic advertisement.

The interface must communicate this distinction clearly.

## 5.5 AI findings integrity

Ensure that:

- AI findings are grounded in actual advertisement evidence.
- Missing evidence is not fabricated.
- Claims are not invented by the model.
- Regulatory references come from the versioned rulebook.
- Prompt-injection content inside advertisements is treated as untrusted data.
- Financial product details are not invented for non-financial advertisements.
- Model limitations are communicated honestly.
- Analysis coverage reflects the actual completeness of media processing.
- Partial analysis cannot be misrepresented as complete analysis.

---

# 6. Fix Advertisement and Analysis State Synchronization

A major issue occurred during manual testing:

The analysis report was complete and displayed findings, but the advertisement header still showed:

`جارٍ التحليل`

Fix the synchronization between:

- Upload state.
- Transcription state.
- Frame extraction.
- AI analysis state.
- Report completion.
- Advertisement version state.
- Human review state.

Separate automated analysis statuses from human approval statuses.

Automated analysis states should accurately communicate:

- Not started.
- Uploading.
- Queued.
- Transcribing.
- Analyzing.
- Completed.
- Failed.
- Partially completed, where supported.

Human approval states should independently communicate:

- Draft.
- Awaiting review.
- Assigned.
- Under review.
- Changes requested.
- Conditionally approved.
- Approved.
- Rejected.
- Archived.

Implement reliable refresh and recovery behavior.

A successful completed analysis must not permanently display an in-progress status.

Avoid duplicate analysis requests caused by repeated clicks, refreshes, polling, or navigation.

Use idempotent operations where appropriate.

Do not automatically repeat paid AI analysis requests unnecessarily.

Preserve the existing failure recovery design for Gemini exhaustion and temporary service errors.

---

# 7. Complete Redesign of the New Advertisement Page

This is one of the highest-priority requirements.

Completely redesign the page used to create and analyze a new advertisement.

Do not retain the current long, visually overwhelming form structure.

Implement a modern guided experience.

## Step 1 — Upload advertisement content

Support existing content types.

Provide:

- A clear drag-and-drop upload area.
- File preview.
- Video duration.
- File name and size.
- Supported formats.
- Upload progress.
- Replace-file action.
- Remove-file action.
- Clear validation errors.

Preserve the uploaded file if unrelated form fields fail validation.

## Step 2 — Advertisement information

Organize:

- Advertisement title.
- Caption.
- Content category.
- Platform.
- Paid advertising declaration.
- Written agreement status.
- AI-generated or AI-modified content declaration.
- Mawthooq license number where applicable.

Use conditional fields so irrelevant requirements are not displayed.

## Step 3 — Organizational and publication context

Organize:

- Workspace.
- Campaign.
- Product.
- Communication type.
- Publication channels.
- Audience.
- Publication method.
- Paid media status.
- Requested decision deadline.
- Notes for the reviewer.

Resolve confusing duplicated fields, especially repeated paid-advertising and platform/channel selections.

Maintain a consistent underlying representation so duplicated controls cannot contradict one another.

Use appropriate defaults based on the selected product and context.

Do not default a cosmetic product to a financial advertisement.

## Step 4 — Review and start analysis

Before starting the AI request, show a clear summary of:

- Uploaded content.
- Associated product.
- Organization.
- Campaign.
- Selected sector and communication type.
- Publication channels.
- Required contextual information.
- AI usage declaration.
- Relevant warnings about conflicting or missing data.

Provide one clear primary action:

`إنشاء الإعلان وبدء الفحص`

The user should understand what will happen before starting the analysis.

Preserve form data when navigating between steps.

Where practical, support safe draft recovery without creating duplicated advertisements.

Provide a clear streamlined experience for mobile users.

---

# 8. Complete Redesign of the Advertisement Details Page

This is the most important daily workspace in SALEEM.

Completely redesign the advertisement details page, including every tab.

The current page must be replaced with a highly usable professional advertisement review workspace.

## 8.1 Advertisement header

The header must clearly display:

- Advertisement title.
- Current version.
- Latest version indicator.
- Product.
- Organization.
- Campaign.
- Advertisement creator.
- Assigned reviewer.
- Human review status.
- Automated analysis status.
- Relevant deadlines.
- Outstanding tasks.

Display automated analysis and human approval as separate concepts.

Avoid large redundant areas and duplicate action buttons.

The available actions must depend on:

- User role.
- Actual backend permissions.
- Advertisement ownership.
- Reviewer assignment.
- Selected version.
- Workflow status.
- Organization feature flags.

Older advertisement versions should be clearly identified as historical snapshots.

Actions that affect the current workflow must never accidentally operate on an old version.

## 8.2 Role-specific next action

Add a prominent next-step area.

Examples:

For a marketer:

- Start analysis.
- Respond to findings.
- Submit for review.
- Address requested changes.
- Upload a modified version.
- Open AI correction tools.
- Fulfill conditional approval requirements.

For an organization administrator:

- Assign an eligible reviewer.
- Review deadlines and pending advertisements.
- Manage escalation where permitted.

For a compliance reviewer:

- Start assigned review.
- Review findings.
- View marketer responses.
- Request changes.
- Escalate to legal.
- Record a permitted decision.

For an external partner:

- Submit permitted content.
- Address requested changes.
- Follow their own advertisement decisions.

Do not display inaccessible actions and rely on the server to reject them.

Hide the action in the interface and enforce the restriction on the server.

## 8.3 Media review workspace

Create a desktop layout that utilizes available screen width effectively.

Provide a prominent video or image preview with:

- Playback controls.
- Current playback timestamp.
- Finding timeline markers.
- Severity-based markers.
- Clickable timestamps.
- Relevant frame previews.
- Synchronized transcript highlighting.
- Easy navigation between findings.
- Full-screen capability.

When a finding references a timestamp, clicking it should seek the media to the appropriate position.

Ensure a practical mobile layout.

## 8.4 Main tabs

Redesign all of the following:

1. Automated Analysis — الفحص الآلي
2. Information — المعلومات
3. Comments — التعليقات
4. Version Comparison — المقارنة
5. History — السجل

All tabs must maintain a consistent visual language.

Avoid repeating entire sections across multiple tabs.

---

# 9. Automated Analysis and Findings Redesign

Completely redesign the automated analysis report.

The report should provide a concise summary containing:

- Number of violations.
- Number of warnings.
- Number of verified rules.
- Number of rules requiring manual verification.
- Analysis coverage.
- Rulebook version.
- Analysis date.
- Model used.
- Current review progress.

Replace the oversized current result banner with a professional and compact result summary.

Each finding card should include:

- Short descriptive title.
- Finding classification.
- Severity.
- Evidence type.
- Associated timestamp.
- Regulatory reference.
- Source and verification status.
- Evidence text.
- Frame thumbnail where available.
- Suggested correction.
- Marketer response.
- Reviewer assessment.
- Current resolution state.

Support filtering by:

- All findings.
- Violations.
- Warnings.
- Unanswered findings.
- Findings requiring correction.
- Findings requiring evidence.
- Reviewer-confirmed findings.
- Findings considered not applicable.
- Resolved findings.

Allow findings to be expanded and collapsed without losing their primary information.

Clearly distinguish between:

- Automated findings.
- Confirmed human assessments.
- Potential regulatory risks.
- Missing evidence.
- Internal company policy findings.

Do not present advisory AI findings as definitive legal judgments.

---

# 10. Redesign Finding Responses and Review Collaboration

Currently, finding responses are displayed in a separate long section at the bottom of the report.

This makes the user scroll extensively and disconnects the discussion from the actual finding.

Replace this design.

## 10.1 Marketer responses

Integrate marketer responses directly into each finding card.

Provide actions such as:

- Agree and will correct.
- Correction completed.
- Disagree.
- Request reviewer guidance.
- Provide supporting evidence.

Require an explanation when appropriate.

Allow the user to see whether the response is saved.

Disable duplicate submissions while a request is in progress.

## 10.2 Reviewer assessments

Integrate reviewer assessments inside the same finding card.

Provide actions such as:

- Confirmed — correction required.
- Valid rule but not applicable to this advertisement.
- Incorrect automated finding.
- Supporting evidence required.
- Correction verified.
- Additional clarification required.

Require justification when dismissing or overriding a finding.

Do not allow unauthorized users to change a reviewer's assessment.

## 10.3 Progress tracking

Display a live progress indicator, such as:

`7 of 9 findings reviewed`

Provide clear navigation to unanswered findings.

Keep historical responses available in an expandable history area.

Do not lose existing response records.

Prevent identical repeated operations from creating unnecessary duplicate history entries.

Preserve auditability if a user legitimately changes a response.

---

# 11. Improve Submission and Review Requirements

The current workflow blocks submission when the marketer has not responded to every finding.

It also blocks all reviewer decisions until every finding has received an individual reviewer response.

Improve this behavior.

## 11.1 Submission by marketing

Allow marketing to submit advertisements with unresolved findings when appropriate.

Provide:

- Clear warning about unanswered findings.
- Optional or required explanation depending on organization policy.
- Ability to request reviewer assistance.
- Clear distinction between submission for review and approval for publication.

Do not treat submission as compliance approval.

## 11.2 Reviewer decisions

Allow authorized reviewers to request changes or reject an advertisement without unnecessarily answering every finding first.

However, normal final approval must remain subject to stricter requirements.

Do not permit normal approval when:

- Confirmed blocking violations remain unresolved.
- Required review actions are incomplete.
- Mandatory conditions have not been fulfilled.
- The selected version is not eligible for approval.
- The current user does not have decision authority.
- Separation-of-duties requirements are violated.

Do not silently bypass existing governance protections.

Enforce the same conditions in the backend.

---

# 12. Review Queue and Reviewer Assignment

Redesign the review queue for administrators, compliance leads, and reviewers.

## 12.1 Role-specific default views

For organization administrators and compliance leads, default to a useful organizational view such as unassigned or all pending requests.

For compliance reviewers, default to advertisements assigned to them.

Add accurate counters beside each filter.

## 12.2 Review queue cards

Display:

- Advertisement title.
- Product.
- Campaign.
- Creator.
- Submission date.
- Decision deadline.
- Assigned reviewer.
- Current version.
- Workflow state.
- Violations and warnings.
- Whether the advertisement is new or resubmitted.
- Relevant urgency or overdue status.

## 12.3 Direct reviewer assignment

Allow authorized managers to assign a reviewer directly from the queue without unnecessarily opening the full advertisement.

Display:

- Full reviewer name.
- Email.
- Role.
- Availability or workload where supported.

Only show eligible assignment candidates.

Prevent assignment to the advertisement uploader.

Reviewers must not assign advertisements to themselves or other reviewers.

## 12.4 Resubmission behavior

Preserve the behavior verified during the Nada Cream test:

A modified advertisement returns to the previous assigned reviewer when that reviewer remains eligible.

If the reviewer is unavailable, removed, or no longer authorized, return the case to an appropriate assignment queue.

Prevent unnecessary duplicate assignment events.

---

# 13. Review Decision Improvements

Completely improve the review decision dialog.

Do not select approval as the default decision.

Require an explicit selection.

Existing decisions should remain:

- Approve.
- Conditional approval.
- Request changes.
- Reject.

Retain the existing structured decision reasons.

Improve the dialog by showing:

- Advertisement title.
- Version being reviewed.
- Automated findings summary.
- Confirmed unresolved findings.
- Resolved findings.
- Required evidence.
- Relevant reviewer responses.
- Existing conditions.

For requesting changes or rejecting an advertisement, require a meaningful reason through structured reason selection and explanation where needed.

For conditional approval, require explicit conditions.

Do not allow an empty conditional approval.

Before confirming, display a clear explanation of the consequences.

All decisions must be tied to an exact advertisement version.

Preserve immutable decision records and integrity hashes.

Do not overwrite an old decision when a new decision is recorded.

---

# 14. Requested Changes Workflow

After a reviewer requests changes, the marketer currently sees the state change but must search through comments or history to discover the exact requested changes.

Fix this.

Display a dedicated decision summary prominently at the top of the advertisement page.

Include:

- Reviewer name.
- Decision date.
- Version reviewed.
- Decision reasons.
- Reviewer explanation.
- Required corrections.
- Outstanding evidence.
- Available next actions.

Provide a clear correction checklist.

Unify duplicated upload buttons such as:

- `رفع إصدار جديد`
- `ارفع النسخة المعدلة`

Use one clear primary action where appropriate.

Use secondary actions for additional available functionality.

Ensure relevant notifications are sent to the advertisement owner after changes are requested.

Notifications must link to the appropriate advertisement and version.

---

# 15. Conditional Approval Lifecycle

Implement a complete conditional approval workflow.

Currently, the reviewer can conditionally approve an advertisement, but the condition is stored as a comment or decision note without a clear fulfillment interface.

This is insufficient.

## 15.1 Structured conditions

When issuing conditional approval, allow the reviewer to define one or more conditions.

Each condition should include:

- Description.
- Required action.
- Supporting evidence requirement.
- Responsible person.
- Status.
- Optional deadline.

## 15.2 Marketer fulfillment

Display conditional approval prominently on the advertisement page.

The marketer should be able to:

- View all conditions.
- Respond to each condition.
- Attach supporting documents.
- Explain how the condition has been fulfilled.
- Submit completed conditions for verification.

A condition should not be stored only as a generic comment.

## 15.3 Reviewer verification

Authorized reviewers should be able to:

- Review fulfillment evidence.
- Confirm that individual conditions have been satisfied.
- Request further evidence.
- Reject insufficient fulfillment.
- Record a final approval when all requirements have been satisfied.

Use an explicit action such as:

`إرسال الشروط للتحقق`

instead of a generic resubmission button when no advertisement content has changed.

## 15.4 Governance requirements

Conditional approval must not be represented as unconditional final approval.

Preserve the distinction throughout:

- Advertisement status.
- Reports.
- Analytics.
- Compliance records.
- External partner views.
- Public verification, where applicable.

The final approval must be a separate auditable decision.

Do not require another AI analysis when only documentary evidence is being provided and the underlying advertisement version and analysis context are unchanged.

If content changes, invalidate the applicability of previous approvals to the new version and require appropriate review.

---

# 16. Complete Version Comparison Redesign

The current Arabic text comparison is difficult to read because added and removed words are mixed together.

Redesign this page completely.

## 16.1 Comparison summary

Display:

- Previous version.
- Current version.
- Previous violations.
- Current violations.
- Previous warnings.
- Current warnings.
- Findings no longer detected.
- Findings remaining.
- New findings.

Do not equate disappearance from an automated report with confirmed regulatory resolution unless appropriately verified.

## 16.2 Side-by-side media comparison

Allow the user to:

- Select two versions.
- View both videos or images.
- Play either video.
- Compare relevant timestamps.
- See previous and current findings.

Provide stable loading behavior and clear version labels.

## 16.3 Caption and transcript comparison

Display previous and updated text in separate readable panels.

Support:

- Arabic RTL.
- English LTR.
- Clearly identified additions.
- Clearly identified removals.
- Sentence-level or phrase-level comparison.
- Accessible visual indications that do not depend solely on color.

Avoid the current difficult-to-read inline Arabic word diff.

## 16.4 Findings comparison

Display full descriptions of:

- Resolved or no-longer-detected findings.
- Persistent findings.
- New findings.

Do not display only repeated regulatory rule codes.

Preserve the relevant evidence.

If displaying a percentage improvement, clearly explain the calculation.

Do not present an arbitrary percentage as a legal compliance score.

---

# 17. History and Audit Trail Redesign

Create a professional chronological timeline.

Each event should display:

- Event title.
- Actor name.
- Actor role at the time of the action, where recorded.
- Date and time.
- Advertisement version.
- Relevant details.
- Reason or explanation.
- Related decision.
- Integrity hash or verification status where available.

Cover existing events and new events, including:

- Advertisement created.
- Analysis completed.
- Advertisement submitted.
- Reviewer assigned.
- Review started.
- Findings assessed.
- Decision recorded.
- Changes requested.
- New version uploaded.
- Conditional approval recorded.
- Condition fulfilled.
- Final approval recorded.
- Risk acceptance.
- Archive or lifecycle events.

Prevent duplicates caused by repeated requests that make no actual change.

Preserve legitimate historical events.

Never remove historical audit events just because the new interface displays them differently.

Do not invent actor information for legacy records where it was never recorded.

Display structured decision reasons as well as decision comments.

Keep decision integrity verification functional.

---

# 18. Comments and Collaboration Redesign

Redesign the comments tab as a professional collaboration workspace.

Provide:

- Modern comment composer.
- Threaded replies.
- Author names and roles.
- Timestamps.
- Optional video timestamps.
- Comment categories.
- Open and resolved states.
- Filtering.
- Reviewer requests.
- Legal opinions where authorized.

Improve mentions using a searchable `@mention` interface instead of a long list of checkboxes.

Only show mention targets that are eligible to participate in the relevant advertisement.

Mentioning a user must never automatically grant unauthorized access.

External partners and external reviewers must not receive access to private advertisements through a mention or notification.

Keep conditional approval requirements separate from ordinary comments.

Keep official review decisions separate from editable conversations.

---

# 19. Advertisement Information Tab Redesign

Reorganize the information tab into readable sections:

## Advertisement details

- Title.
- Description.
- Creator.
- Campaign.
- Product.
- Current version.

## Publication information

- Platform.
- Channels.
- Audience.
- Paid advertising.
- Publication method.
- Requested publication or decision date.

## Regulatory context

- Sector.
- Product type.
- Communication type.
- Relevant regulatory packages.
- Applicable organization policies.

## Declarations and evidence

- AI usage.
- Written agreement.
- Mawthooq information where applicable.
- Supporting documentation.

## Workflow information

- Assigned reviewer.
- Current status.
- Decision history summary.
- Outstanding requirements.

Clearly indicate which information is editable and which is a historical snapshot.

Respect the current advertisement state and the user's permissions.

---

# 20. Organization Dashboard Redesign

The current application uses a generic page titled:

`فحوصاتي`

for several organizational roles.

This does not adequately represent their responsibilities.

Create role-specific dashboards.

## Organization administrator dashboard

Show organizational information such as:

- Advertisements awaiting review.
- Unassigned advertisements.
- Advertisements under review.
- Requested changes.
- Conditional approvals.
- Approved advertisements.
- Rejected advertisements.
- Overdue reviews.
- Active campaigns.
- Reviewer workload.
- Recent organizational activity.

Where permitted, provide shortcuts to:

- Assign reviewers.
- Manage campaigns.
- Manage members.
- Manage products.
- Manage external partners.
- View analytics.

## Marketing dashboard

Show:

- My advertisements.
- Drafts.
- Analysis in progress.
- Findings requiring action.
- Requested changes.
- Conditional approval conditions.
- Recent decisions.
- Approved advertisements.

Provide direct access to creating advertisements and permitted correction tools.

## Compliance reviewer dashboard

Show:

- My assigned reviews.
- Awaiting review.
- Reviews in progress.
- Resubmitted advertisements.
- Pending condition verification.
- Deadlines.
- Recent decisions.

Do not expose unauthorized organization-wide analytics.

## Compliance lead dashboard

Show authorized team responsibilities:

- Pending assignments.
- Review workload.
- Regulatory and internal policy tasks.
- Escalations.
- Review performance where permitted.

## Other roles

Provide meaningful dashboards for:

- Owner.
- Legal advisor.
- External reviewer.
- Viewer.
- External partner.

Use each role's actual permissions and data scope.

Clearly distinguish personal checks from organizational advertisements.

---

# 21. Organization Workspace Restructuring

Currently, organization settings, roles, features, partner links, risk acceptance, and internal policies are repeated underneath multiple workspace tabs.

This creates major duplication.

Do not create unnecessary new sidebar pages when suitable pages already exist.

Keep the existing overall navigation structure, but reorganize the content.

## The Team and Workspace page

Use dedicated tabs:

1. Overview.
2. Campaigns.
3. Members.
4. Invitations.
5. External Partners.
6. Workspace Settings.

Each tab should render only its relevant content.

### Overview

Display workspace activity, statistics, and relevant advertisements.

Distinguish unique advertisements from individual analysis runs and versions.

### Campaigns

Display:

- Campaign list.
- Campaign creation.
- Campaign name.
- Brand.
- Start and end dates.
- Associated products where supported.
- Advertisement count.
- Campaign status.
- Relevant campaign activity.

Do not display unrelated organization settings under every campaign.

### Members

Display:

- Member name.
- Email.
- Actual role.
- Membership status.
- Permitted member actions.

Verify the potential owner-role display issue observed during testing.

The owner appeared with an incorrect organization administrator role label in one member interface.

Investigate whether this is a presentation issue or a real role-data issue.

Do not accidentally demote or modify an existing owner.

### Invitations

Display:

- Create invitation.
- Email.
- Role.
- Pending invitations.
- Invitation status.
- Permitted revoke or resend actions.

### External partners

Provide dedicated management of external partner accounts and submission links.

### Workspace settings

Display:

- Organization name.
- Organization sector.
- Brand names.
- Relevant organizational settings.

Replace the generic label `مساحة الوكالة` with a neutral label such as `مساحة العمل`.

---

# 22. Roles and Permissions Page

Preserve the existing nine-role model.

## Primary operational roles

- Organization administrator.
- Marketer.
- Compliance reviewer.
- External partner.

## Additional organizational roles

- Owner.
- Compliance lead.
- Legal advisor.
- External reviewer.
- Viewer or auditor.

The owner remains a fundamental governance role even if the demo selector places it under advanced roles.

The primary versus advanced grouping must not change actual authority.

Redesign the existing Roles and Permissions page.

Include:

- Current user role.
- Role descriptions.
- Enabled and disabled roles.
- Number of members in each role.
- Clear explanations of permission conditions.
- Searchable, readable permission matrix.
- Accessible visual indicators for allowed, forbidden, and conditional permissions.

Correct role descriptions so they reflect the actual current backend behavior.

Remove duplicated role-management sections from unrelated pages.

Prevent disabling a role that still has assigned members.

Preserve ownership restrictions and the existing prohibition on unauthorized ownership changes.

---

# 23. RBAC and Governance Requirements

Permissions must always be based on actual organization membership and role.

Never use logic such as:

`if email === "marketer@demo.saleem.app"`

Demo accounts are only examples.

The same permissions must work for every newly created organization and every newly invited member.

Preserve and verify the previously implemented governance rules.

## Marketer

- Can create advertisements where authorized.
- Can analyze permitted content.
- Can respond to findings.
- Can submit advertisements for review.
- Can upload corrected versions of their advertisements.
- Can propose claims.
- Cannot approve their own advertisements.
- Cannot approve their own claim proposals.
- Cannot manage organization membership or internal governance without a separately authorized role.

## Compliance reviewer

- Can review assigned advertisements.
- Can assess findings.
- Can record permitted decisions.
- Cannot review an advertisement they uploaded.
- Cannot assign cases to themselves.
- Cannot reassign cases to others.
- Cannot modify the marketer's advertisement content.
- Cannot upload a corrected version on behalf of marketing.
- Cannot access unauthorized organization-wide analytics.

## Organization administrator

- Can manage members and permitted organization settings.
- Can manage products and relevant features.
- Can assign eligible reviewers.
- Can review and decide where authorized.
- Cannot improperly grant, remove, or modify ownership.

## Compliance lead

- Can assign and reassign eligible reviewers.
- Can manage permitted regulatory packages and internal policies.
- Can review and decide within authorized scope.
- Cannot bypass separation-of-duties requirements.

## Legal advisor

- Can access assigned or previously answered legal cases.
- Can view the evidence relevant to those cases.
- Can provide legal opinions.
- Cannot issue advertisement approval decisions.
- Cannot browse unrelated advertisements or confidential organizational information.

## External partner

- Can access only authorized workspaces, links, and its own submissions.
- Can create advertisements only through authorized partner mechanisms.
- Can respond to findings and upload permitted revisions of its own advertisements.
- Cannot access organization-wide confidential information.
- Cannot approve advertisements.

## External reviewer

- Can access only advertisements explicitly shared with them.
- Cannot receive unrestricted organization access.
- Must not obtain additional permissions through direct URLs or mentions.

## Viewer

- Read-only within the authorized data scope.
- Cannot create, edit, approve, assign, or delete content.

## Owner

- Preserve existing owner authority.
- Preserve organization isolation.
- Preserve all relevant separation-of-duties safeguards.

Do not silently expand permissions while redesigning the interface.

For genuinely new actions required by this specification, explicitly define their permission checks and add backend tests.

Update frontend permissions, database policies, server authorization, and documentation consistently.

---

# 24. Advanced Features Page Redesign

The current Features page contains twelve features with minimal visual grouping.

Organize them into categories.

## Approval and governance

- Multi-stage approval.
- Risk acceptance.
- Self-approval.

## Advertisement management

- External partners.
- Multiple advertisement variants.
- Advertisement lifecycle.

## Compliance

- Internal policies and brand guidelines.
- Readability hints.

## Intelligence and analytics

- Analytics.
- Ask SALEEM.

## Integrations

- API and Webhooks.
- Slack and Microsoft Teams notifications.

Each feature should display:

- Name.
- Description.
- Enabled or disabled state.
- Configuration requirements.
- Appropriate permissions.
- Relevant dependencies.
- Clear status feedback.

When a feature has additional configuration, show it within that feature's settings.

For example, move risk acceptance authorization management into the Risk Acceptance feature.

Do not duplicate all feature settings inside Team and Workspace.

Ensure feature flags are enforced in the backend.

A disabled feature must not remain accessible through direct API requests or manually entered URLs.

Update feature descriptions to match actual functionality rather than aspirational behavior.

---

# 25. Risk Acceptance and Self-Approval Governance

Review these two features carefully.

Risk acceptance must remain distinct from compliance approval.

A risk acceptance decision must not:

- Remove confirmed regulatory violations.
- Be counted as a compliance approval.
- Override mandatory legal requirements.
- Automatically authorize publication.
- Be available to unauthorized users.

Display:

- Accepted risk.
- Responsible risk acceptor.
- Justification.
- Applicable version.
- Decision date.
- Relevant limitations.

Preserve the existing model where risk acceptor is a permission, not a separate organizational role.

Self-approval must remain disabled by default.

If an organization enables it, enforce explicitly configured, restricted eligibility requirements.

Do not silently undermine separation of duties.

Blocking violations and mandatory unmet approval conditions must not become approvable simply because self-approval is enabled.

Clarify any governance conflict with existing architecture before introducing changes.

---

# 26. Internal Company Policies

Review the existing internal company rule system.

During testing, duplicate internal rules concerning guaranteed financing approval appeared.

Investigate their origin and prevent unnecessary duplicate active rules.

Do not automatically delete historical rules.

Provide appropriate duplicate warnings for new proposals.

Preserve rule version history and approval history.

Redesign the Company Rules page as the central location for:

- Internal policies.
- Brand guidelines.
- Logo requirements.
- Brand color requirements.
- Approved advertising language.
- Disallowed claims.
- Required internal disclosures.
- Document uploads.
- Extracted policy proposals.
- Rule approvals.

Generated internal rules must remain drafts until approved by an authorized person.

Preserve separation of duties between rule authors and approvers.

Clearly distinguish internal company policies from Saudi government regulatory rules.

---

# 27. Comprehensive External Partner Workflow Redesign

The external partner experience is currently incomplete and difficult to use.

A partner account currently displays only a generic dashboard and an advertisements page.

There is no clear way to access assigned submission links from inside the account.

Redesign this experience comprehensively.

## 27.1 Partner invitation and identity

Distinguish between:

- Partner account.
- Organization membership.
- Partner access approval.
- Partner submission link.
- Campaign.
- Permitted products.
- Permitted channels.

An administrator must be able to invite an external partner, approve eligible access, and associate the partner with the appropriate submission scope.

Do not treat possession of an unassigned link as unrestricted access to organizational data.

## 27.2 Partner link management

Allow authorized administrators to create and manage partner links with:

- Link name.
- Associated partner or agency.
- Associated organization.
- Associated campaign.
- Allowed products.
- Allowed communication types where relevant.
- Allowed publication channels.
- Welcome message.
- Submission instructions.
- Link expiry.
- Active or disabled state.
- Submission limits.

Display:

- Number of submissions.
- Authorized partner accounts.
- Creation information.
- Expiration status.
- Relevant usage history.

Preserve secure link generation.

Do not store reusable raw secrets insecurely merely to provide a copy button.

Where a token cannot safely be displayed again, provide secure regeneration or rotation.

Old rotated or revoked links must stop working.

## 27.3 Correct link origin

Ensure partner links use the correct application origin.

During manual testing, `localhost:3000` was the actual working frontend origin.

Do not hardcode either `3000` or `4173`.

Use the validated application origin or deployment configuration.

Ensure local development links, previews, and production links work appropriately.

## 27.4 Partner dashboard

Create a dedicated partner dashboard.

The partner should have clear access to:

- My available submission links.
- Authorized organizations.
- Relevant campaigns.
- My advertisements.
- My drafts.
- Pending reviews.
- Requested changes.
- Conditionally approved advertisements.
- Approved advertisements.
- Notifications and decisions.

Suggested restricted partner navigation:

- Home.
- My Advertisements.
- Submit Advertisement.
- Available Submission Links.
- Notifications and Decisions.

These sections must not expose other organizations or other users' advertisements.

## 27.5 Partner submission page

Improve the current partner submission form.

Display:

- Organization name.
- Agency or partner identity.
- Campaign.
- Welcome message.
- Submission instructions.
- Allowed products.
- Allowed channels.
- Appropriate communication types.
- Upload action.
- Existing partner submissions and their states.

Do not default a cosmetic advertisement to a financial advertisement.

Enforce all product and channel restrictions on the server.

Do not hide the submission instructions configured by the administrator.

## 27.6 Fix the single-active-advertisement limitation

During testing, the partner received:

`لديك إعلان قيد المراجعة. انتظر القرار قبل إرسال آخر.`

However, the previous advertisement appeared to be a draft.

Investigate the actual blocking condition.

Fix misleading error messages.

Implement a configurable maximum number of active submissions per partner, appropriate for agencies managing multiple advertisements.

Clearly define which states count toward the limit.

Allow partners to:

- Continue existing drafts.
- Cancel or archive their own eligible unsubmitted drafts.
- Resume failed uploads.
- Follow existing reviews.
- Submit corrected versions.

Show the specific advertisement preventing a new submission when a limit is reached.

Do not delete submitted audit history to bypass a submission limit.

Enforce configurable limits atomically at the backend to prevent concurrent creation from bypassing them.

## 27.7 Partner revision and review lifecycle

Partners should be able to complete the entire authorized workflow:

1. Access an assigned submission link.
2. Create an advertisement.
3. Upload content.
4. Run permitted analysis.
5. Submit the advertisement.
6. Receive reviewer feedback.
7. Upload a corrected version.
8. Resubmit for review.
9. Receive the final decision.

Support conditional approval fulfillment where appropriate.

A partner must never be able to approve its own advertisement.

## 27.8 Multi-organization security

A partner may work with multiple organizations.

Keep every organization's data isolated.

Do not expose:

- Internal members.
- Unrelated advertisements.
- Unrelated partner links.
- Private product libraries.
- Confidential internal policies.
- Organization-wide analytics.
- Unauthorized files.
- Private reviewer discussions.

Test both frontend navigation and direct database/API access.

---

# 28. Notifications System Improvements

Ensure relevant notifications are generated for:

- Analysis completion.
- Analysis failure.
- Advertisement submission.
- Reviewer assignment.
- Requested changes.
- Legal escalation.
- Conditional approval.
- Condition fulfillment requests.
- Final approval.
- Rejection.
- Partner access updates.

Notifications should contain:

- Relevant advertisement.
- Current version.
- Event description.
- Date.
- Appropriate navigation link.

Support read and unread states.

Avoid duplicate notifications caused by repeated or idempotent operations.

Ensure recipients are authorized to access the linked resource.

Do not leak sensitive advertisement details to unauthorized users.

---

# 29. New Feature — SALEEM Fix / الإصلاح الذكي

Implement a major new capability called:

**SALEEM Fix — الإصلاح الذكي**

The goal is to transform SALEEM from a platform that only identifies advertisement problems into a platform that also helps marketing teams correct them.

This feature must integrate with the existing advertisement analysis and version management systems.

## 29.1 Available correction methods

After automated analysis, authorized marketers should have three clear options:

### Option A — Manual correction

Upload an externally modified advertisement.

Preserve the current manual revision workflow.

### Option B — AI-assisted correction

Use AI to help correct the existing advertisement while preserving its original identity and purpose.

### Option C — Generate a replacement advertisement

Generate an alternative advertisement based on:

- The original advertisement.
- Product information.
- Verified brand assets.
- Authorized brand guidelines.
- Regulatory findings.
- Reviewer feedback.
- Marketing instructions.

## 29.2 AI correction workspace

Create a professional correction wizard.

Display:

- Original advertisement.
- Current findings.
- Reviewer-confirmed corrections.
- Suggested corrective actions.
- Selected findings to address.
- Additional instructions.

Allow the marketer to choose preferences such as:

- Preserve the original product.
- Preserve brand identity.
- Preserve the original advertisement concept.
- Preserve its approximate duration.
- Preserve its aspect ratio.
- Preserve the language.
- Select an appropriate voice.
- Maintain or change the visual style where permitted.

Do not allow the AI correction system to invent new product benefits or unsupported claims.

## 29.3 AI-generated correction plan

Before modifying content, generate a structured correction plan.

For each selected finding, explain:

- Original problem.
- Relevant evidence.
- Proposed correction.
- Affected timestamp or text.
- Whether the original media needs editing.
- Whether a new voiceover is needed.
- Whether documentary evidence is still required.

Distinguish problems that AI can help fix from problems requiring human evidence or legal decisions.

For example:

AI may remove a guaranteed-result statement.

AI must not invent:

- A Mawthooq license number.
- A written agreement.
- Regulatory approval.
- Clinical testing evidence.
- Product authorization.
- A false brand endorsement.

## 29.4 Text and caption correction

Implement the first functional correction layer using the existing AI provider architecture.

Support:

- Improved advertisement captions.
- Corrected scripts.
- Removal of unsupported absolute claims.
- Suggested disclosures.
- Rewritten calls to action.
- Clear explanations of changes.

Allow the marketer to edit the proposed text before accepting it.

Display original and proposed text side by side.

## 29.5 Voiceover and on-screen correction

Implement an extensible media editing layer supporting, where technically possible:

- Replacement of misleading voiceover.
- Removal or replacement of problematic on-screen text.
- Addition of required disclosures.
- Removal of problematic video segments.
- Adding readable disclosure overlays.
- Updating captions and subtitles.

Use deterministic media-editing tools where they are sufficient, rather than regenerating an entire video unnecessarily.

For example, an advertisement may only require:

- Replacing the voiceover.
- Removing an unsupported claim from the final frame.
- Adding a disclosure at the beginning.

Preserve the original media file.

## 29.6 AI-generated replacement advertisements

Create a provider abstraction for video and audio generation.

Potential providers include:

- Gemini-compatible capabilities for text and planning.
- HeyGen or another authorized provider for voice generation.
- Suitable authorized video-generation providers.
- Local media processing utilities where supported.

Do not assume the HeyGen ChatGPT plugin is automatically usable by the SALEEM application itself.

Real application integration requires an authorized API, supported credentials, and appropriate provider access.

If a required provider is not configured, show a clear configuration-required state.

Do not fabricate a generated video or claim a video-generation capability that was not implemented.

Do not make paid generation requests during this implementation without authorization.

## 29.7 Preview and user approval

Before accepting the generated correction, allow the user to:

- Preview the advertisement.
- Read the corrected transcript and caption.
- Compare original and proposed content.
- Review the correction plan.
- See which findings were addressed.
- Edit instructions.
- Cancel the generated draft.
- Explicitly accept the proposed version.

A generated correction must not automatically replace the original advertisement.

## 29.8 Version integration

When accepted, save the corrected advertisement as a new version under the existing advertisement identity.

Preserve:

- Original advertisement.
- Previous versions.
- Historical findings.
- Previous decisions.
- Correction instructions.
- AI correction metadata.
- Relevant provider information.

Do not inherit a previous approval onto the newly generated version.

## 29.9 Mandatory re-analysis

An AI-generated or AI-corrected advertisement must undergo fresh compliance analysis before normal approval.

AI must never approve its own output.

After analysis:

- Compare it with the previous version.
- Identify addressed findings.
- Identify remaining findings.
- Identify new findings.
- Allow submission for human review.

Do not guarantee that AI-generated content is legally compliant.

## 29.10 Cost and quota controls

Implement appropriate controls for:

- Estimated generation cost.
- Organization usage limits.
- Remaining available quota, where supported.
- Generation confirmation.
- Failed jobs.
- Cancellation.
- Retry policies.
- Progress states.
- Duplicate request prevention.

Separate analysis usage from advertisement-generation usage.

Handle overloaded providers and exhausted quotas correctly.

Do not automatically retry chargeable generation requests without appropriate safeguards.

Respect organization permissions and feature flags.

Review privacy, media processing, and third-party data-sharing considerations before sending organizational advertisements to a provider.

---

# 30. SALEEM Fix Example — Nada Cream

Use the manual Nada Cream test as a reference acceptance scenario.

The original advertisement included statements such as:

- Complete pigmentation removal within three days.
- Guaranteed results for all skin types.
- No side effects.

The corrected version used:

“إعلان مدفوع. كريم ندى للعناية اليومية بالبشرة. استخدميه وفق تعليمات الاستخدام الموضحة على العبوة. جرّبيه الآن. هذا المحتوى الإعلاني التجريبي مولّد بالذكاء الاصطناعي.”

The manually tested results were:

## Version 1

- Six violations.
- Three warnings.
- Nine total displayed findings.

## Version 2

- Zero violations.
- Two warnings.
- Seven previous findings no longer detected.
- Two Mawthooq-related warnings remaining.

The first and second versions were analyzed with different Gemini models, so this example must not be presented as a controlled model accuracy benchmark.

The remaining warnings concern contextual and documentary requirements.

Do not invent documentation to remove them.

Use this scenario to test whether SALEEM Fix can:

- Propose meaningful corrections.
- Remove unsupported claims.
- Suggest appropriate disclosure.
- Preserve the product identity.
- Save a new advertisement version.
- Reanalyze corrected content.
- Compare the versions.
- Preserve unresolved documentary requirements.

---

# 31. Complete Public Landing Page Redesign

The current public homepage focuses primarily on the concept:

`افحص قبل أن تنشر`

However, SALEEM now offers significantly more than an automated advertisement checking service.

Completely redesign the public landing page to reflect the current product.

The design should be suitable for presenting SALEEM to:

- Saudi organizations.
- Banks and financial institutions.
- Marketing departments.
- Compliance teams.
- Advertising agencies.
- Content creators.
- Potential business customers.
- Innovation programs and investors.

## 31.1 Header and navigation

Create a clean, modern public navigation experience.

Include appropriate links for:

- Homepage.
- Product capabilities.
- How SALEEM works.
- Regulatory guide.
- Sample report.
- Login.
- Existing authorized demo or onboarding flow.

Do not advertise unavailable plans, integrations, or capabilities as implemented.

## 31.2 Hero section

Create a stronger value proposition reflecting the complete product.

Suggested Arabic direction:

“من الإعلان إلى الاعتماد، في مساحة عمل واحدة.”

Supporting message:

“افحص إعلاناتك بالذكاء الاصطناعي، اكتشف المخاطر التنظيمية، عالج الملاحظات، ونسّق المراجعة والاعتماد قبل النشر.”

Show a high-quality product interface preview demonstrating the actual platform.

Include clear primary calls to action, such as:

- Start an advertisement check.
- View a sample report.
- Try the available demo experience.

Avoid misleading claims about free availability or guaranteed compliance.

## 31.3 How SALEEM works

Show the complete advertisement journey:

1. Create an advertisement.
2. Upload media.
3. Analyze regulatory risks.
4. Review findings and evidence.
5. Correct the advertisement.
6. Upload or generate a revised version.
7. Submit for human review.
8. Record the decision.
9. Preserve the compliance history.

## 31.4 Product capabilities

Present the actual implemented capabilities:

- AI advertisement analysis.
- Arabic speech transcription.
- Timestamp-based evidence.
- Regulatory rule applicability.
- Human approval workflows.
- Advertisement version comparison.
- Organizational roles and permissions.
- Internal company policies.
- External partner collaboration.
- Campaigns and products.
- Compliance decision history.
- Analytics.
- SALEEM Fix when genuinely operational.

Clearly identify any capabilities that are still experimental or provider-dependent.

## 31.5 Organizational workflows

Explain how different users collaborate:

- Marketing creates advertisements.
- Compliance reviews them.
- Legal provides specialized opinions when needed.
- Authorized managers coordinate the workflow.
- External partners submit and revise their content.

Illustrate the workflow visually without exposing confidential data.

## 31.6 Trust and transparency

Explain:

- Human decision responsibility.
- Evidence-based findings.
- Versioned regulatory references.
- Access control.
- Decision history.
- AI limitations.

Do not imply that SALEEM is officially endorsed by Saudi regulators unless documented authorization exists.

Do not claim that an automated check guarantees legal compliance.

## 31.7 Responsive design

The redesigned landing page must look professional on:

- Desktop.
- Laptop.
- Tablet.
- Mobile.

Provide complete Arabic and English versions.

---

# 32. Redesign the Public Sample Report Page

Completely redesign the public page accessed through:

`شاهد تقريرًا جاهزًا`

The current sample report uses an older herbal tea advertisement.

Replace the primary sample with the fictional **Nada Cream — كريم ندى** advertisement used during our manual testing.

Preserve the original sample if it is still needed for backwards compatibility or existing tests, but do not make it the primary public showcase.

## 32.1 Sample advertisement

Use the original 15-second Nada Cream video and the corrected version with Arabic narration if available in the authorized project assets.

Locate the actual assets before implementation.

If these files are unavailable, clearly document the exact missing assets and provide a configurable sample asset structure.

Do not substitute an unrelated video while claiming it is the tested Nada Cream advertisement.

Do not expose private local database records or private storage links on the public page.

Use sanitized, dedicated demonstration assets.

## 32.2 Public sample experience

Build the public sample using the same improved visual design as the authenticated advertisement details page.

Show:

- Advertisement title.
- Video preview.
- Automated analysis results.
- Speech transcription.
- Timestamp-linked evidence.
- Suggested corrections.
- Regulatory references.
- Original and corrected versions.
- Version comparison.
- Example reviewer feedback.
- Example recorded decisions.
- Example audit timeline.

Clearly label all fictional or demonstration data.

Do not imply that the demonstration constitutes regulatory approval.

## 32.3 Interactive sample report

Allow visitors to:

- Play the original video.
- Play the modified version.
- Select findings.
- Navigate to timestamps.
- Expand evidence.
- Inspect suggested corrections.
- Compare versions.
- Explore an example review workflow.

Provide the tested example showing improvement from six violations and three warnings to zero violations and two warnings, with appropriate explanation of what those numbers represent.

Do not present these results as a universal accuracy claim.

## 32.4 Public access restrictions

The public sample report must be read-only.

Visitors must not be able to:

- Upload a version to the public sample.
- Modify sample findings.
- Submit review decisions.
- Change conditions.
- Write private comments.
- Access internal workspace information.
- Trigger paid generation or analysis requests.

Replace inappropriate internal action buttons with suitable demonstrations or login/onboarding calls to action.

## 32.5 Conversion

Add a clear call to action:

`ابدأ فحص إعلانك الآن`

The public sample should communicate the practical value of SALEEM and encourage eligible visitors to explore the actual product.

---

# 33. Global Navigation and Accessibility Improvements

Review the entire application navigation.

Correct:

- Broken or awkward tab overflow.
- Unnecessary scroll indicators.
- Inconsistent button locations.
- Unclear active navigation states.
- Duplicate sidebar functionality.
- Excessive desktop whitespace.
- Poor mobile layouts.
- Inconsistent Arabic and English labels.
- Hard-to-read small text.

Use consistent icons and accessible labels.

Support keyboard navigation for:

- Tabs.
- Menus.
- Dialogs.
- Forms.
- Finding cards.
- Video controls.

Ensure focused elements remain visible.

Use adequate contrast.

Do not rely solely on colors for status information.

Make all critical workflows usable on both desktop and mobile.

---

# 34. Database and Backend Implementation Requirements

Implement any required database changes using safe new migrations.

Reuse existing tables and structures where appropriate.

Introduce dedicated structures only when justified, such as for:

- Conditional approval requirements.
- Condition fulfillment evidence.
- Partner link assignments.
- Configurable submission limits.
- AI correction jobs.
- AI correction plans.
- Correction metadata.
- Sector-specific product attributes.
- Stable finding groups.

Avoid unnecessary database duplication.

Preserve compatibility with historical records.

Review all relevant:

- RLS policies.
- Storage authorization.
- Edge Functions.
- RPC functions.
- Server-side role checks.
- Feature flags.
- Status transition checks.
- Cross-organization isolation.

Every new write operation must validate its permissions server-side.

Use transaction-safe operations for sensitive workflow transitions.

Ensure duplicate requests cannot create multiple versions or conflicting decisions.

---

# 35. Security Validation

Perform a comprehensive security review of all changed functionality.

Verify that:

- Direct URLs do not bypass permissions.
- Direct API calls do not bypass permissions.
- Users cannot access other organizations' records.
- Marketers cannot approve advertisements.
- Reviewers cannot assign cases.
- Reviewers cannot modify marketer-owned media.
- Viewers cannot write data.
- Legal advisors cannot approve advertisements.
- Legal advisors cannot access unrelated cases.
- Partners cannot access other partners' advertisements.
- Partners cannot use unauthorized submission links.
- Partners cannot select unauthorized products.
- Partners cannot publish through unauthorized channels.
- External reviewers cannot browse unshared advertisements.
- Mentions cannot grant unauthorized access.
- Notifications cannot leak private information.
- Revoked partner links stop working.
- Disabled features cannot be used through direct requests.
- New organizations enforce the same permissions as the demo organization.
- Role changes take effect properly.
- Previously loaded data is cleared when changing workspaces or demo roles.
- Historical decisions remain immutable.

Test negative cases by making direct backend requests with inappropriate roles.

Do not consider frontend button hiding sufficient security validation.

---

# 36. Testing and Acceptance Criteria

Run and extend all existing test suites.

Include:

- Frontend unit tests.
- Backend tests.
- Database tests.
- pgTAP tests.
- RBAC integration tests.
- Playwright end-to-end tests.
- TypeScript checks.
- Linting.
- Edge Function validation.
- Production build verification without deploying.

Do not reduce test coverage simply to make the new implementation pass.

When changing existing tests, explain the legitimate changed requirement.

## 36.1 Complete internal workflow test

Test the following using real application workflow operations:

1. Organization administrator creates Nada Cream.
2. Marketer creates a new advertisement.
3. Marketer selects the correct product and communication context.
4. Advertisement analysis completes.
5. Incorrect financial rules are excluded.
6. Findings are grouped correctly.
7. Marketer responds to findings.
8. Marketer submits the advertisement.
9. Organization administrator assigns a reviewer.
10. Assigned reviewer starts the review.
11. Reviewer requests changes.
12. Marketer receives the decision.
13. Marketer uploads a corrected version.
14. The corrected version is analyzed.
15. Version comparison is displayed.
16. Advertisement returns to the eligible assigned reviewer.
17. Reviewer records conditional approval.
18. Marketer views and fulfills the conditions.
19. Reviewer verifies the evidence.
20. Reviewer records a new final approval.
21. All events appear accurately in the audit trail.

For automated tests, use deterministic test providers or fixtures where necessary.

Do not label synthetic test responses as real Gemini analysis.

## 36.2 External partner workflow test

Test:

1. Administrator creates a campaign.
2. Administrator invites an external partner.
3. Administrator approves relevant partner access.
4. Administrator creates a restricted partner link.
5. Administrator associates the correct partner and campaign.
6. Partner accesses the assigned link from their dashboard.
7. Partner sees the correct products and channels.
8. Partner creates a draft.
9. Partner uploads and submits an advertisement.
10. Administrator assigns a reviewer.
11. Reviewer requests changes.
12. Partner receives feedback.
13. Partner uploads a corrected version.
14. Reviewer records a decision.
15. Partner sees only its own result.

Also test:

- Multiple active submissions.
- Configured limits.
- Draft cancellation.
- Revoked links.
- Expired links.
- Unauthorized partner accounts.
- Direct API attempts.
- Cross-organization and cross-partner isolation.

## 36.3 Conditional approval tests

Verify:

- Conditions cannot be omitted when issuing conditional approval.
- Unauthorized users cannot fulfill or verify conditions.
- Condition evidence remains attached to the correct version.
- Incomplete conditions prevent final approval.
- Completed conditions can be verified without unnecessary media reanalysis.
- Final approval is a separate decision.
- Historical conditional decisions remain unchanged.

## 36.4 SALEEM Fix tests

Verify:

- Permission checks.
- Feature enablement.
- Correction plan creation.
- Caption and script correction.
- User preview and acceptance.
- Correct provider configuration handling.
- No fabricated generation results.
- No fabricated regulatory evidence.
- Version creation.
- Preservation of the original.
- Mandatory reanalysis.
- Quota handling.
- Failed job recovery.
- Duplicate generation prevention.
- No automatic approval.

## 36.5 Visual and usability tests

Inspect the redesigned pages in the browser.

Test Arabic and English layouts at representative widths:

- 375px.
- 768px.
- 1024px.
- 1440px.
- 1920px.

Capture before-and-after screenshots for the major redesigned pages.

Verify:

- No broken layouts.
- No horizontal overflow.
- No clipped Arabic text.
- No hidden primary actions.
- No confusing duplicated buttons.
- Proper responsive video previews.
- Usable form controls.
- Accessible dialogs.

Do not report the visual redesign as complete based only on a successful build.

---

# 37. Implementation Priorities

Implement the project in coordinated phases.

## P0 — Critical correctness and security

- Analysis state synchronization.
- Regulatory applicability.
- Finding duplication.
- Authorization enforcement.
- Review approval restrictions.
- External partner access and submission bugs.
- Conditional approval integrity.
- Decision and audit preservation.

## P1 — Core workflow and UI/UX

- Complete New Advertisement page redesign.
- Complete Advertisement Details page redesign.
- Automated Analysis tab.
- Information tab.
- Comments tab.
- Comparison tab.
- History tab.
- Role-specific dashboards.
- Review queue.
- Reviewer assignment.
- Decision dialogs.
- Requested changes experience.
- Conditional approval workspace.

## P2 — Organization management

- Dynamic product forms.
- Workspace restructuring.
- Campaign management.
- Member management.
- Role settings.
- Features page.
- Company policy management.
- External partner management.
- Notifications.

## P3 — AI advertisement correction

- SALEEM Fix interface.
- Correction plans.
- Caption and script generation.
- Voiceover and text overlay correction.
- Media editing integration.
- Video generation abstraction.
- Version integration.
- Quota and cost controls.

## P4 — Public product presentation

- Complete homepage redesign.
- Updated product positioning.
- Updated public navigation.
- Nada Cream public sample report.
- Interactive version comparison.
- Public demonstration workflow.

Complete as much as technically possible across all phases.

Do not stop after writing an implementation plan.

Implement working functionality.

Provider-dependent requirements must be reported honestly as implemented, partially implemented, or blocked.

---

# 38. Documentation Requirements

Update the appropriate project documentation.

Include:

- New architecture and component changes.
- New database migrations.
- Updated advertisement lifecycle.
- Updated conditional approval workflow.
- Updated external partner workflow.
- Updated permission matrix.
- Dynamic product structure.
- Finding grouping logic.
- Regulatory applicability improvements.
- SALEEM Fix architecture.
- AI provider configuration instructions.
- Quota and cost controls.
- Updated local development instructions.
- Updated demo instructions.
- Known limitations.

Maintain the existing architectural decision log.

Record significant governance and engineering decisions.

Create a consolidated implementation checklist that maps every section in this specification back to the corresponding work.

Suggested documentation file:

`docs/saleem-v2/COMPREHENSIVE_UPGRADE.md`

The checklist must cover all 122 originally collected improvements, including overlapping requirements that were consolidated into a single implementation.

Use explicit statuses:

- Implemented and verified.
- Implemented but not runtime-verified.
- Partially implemented.
- Blocked.
- Not applicable after investigation.

Do not silently omit requirements.

---

# 39. Git and Delivery Requirements

Keep changes organized and reviewable.

Prefer meaningful commits grouped by functional area, rather than one unstructured commit containing unrelated changes.

Suggested commit categories:

- Workflow and governance fixes.
- Regulatory applicability and finding grouping.
- Advertisement creation and review redesign.
- Conditional approval and version management.
- Organization workspace restructuring.
- External partner workflow.
- SALEEM Fix.
- Public landing and sample report redesign.
- Tests and documentation.

Never force-push existing shared branch history.

After completing the work:

- Run the relevant tests.
- Inspect the final Git diff.
- Check for accidentally included credentials.
- Check generated files and unnecessary dependencies.
- Confirm that existing user data and historical decisions are preserved.
- Commit changes to `integrate/pr-1-gemini`.
- Push normally to the same branch if repository permissions allow.

Do not merge existing pull requests.

Do not merge into `master`.

Do not deploy.

Do not apply migrations to the hosted Supabase project.

If a push is blocked, report the exact blocker and preserve the local commits.

---

# 40. Final Implementation Report

At completion, provide a detailed report containing the following sections.

## A. Executive summary

Explain what changed and what SALEEM can now do.

## B. Implementation checklist

Show every consolidated requirement with its actual implementation status.

## C. UI/UX redesign

List each redesigned page and include relevant screenshots.

## D. Workflow improvements

Explain the internal marketing-to-compliance workflow and the external partner workflow.

## E. Security and permissions

Explain the security fixes, newly introduced permissions, and negative access tests.

## F. Regulatory engine

Explain:

- Finding grouping.
- Applicability changes.
- Updated rule coverage.
- Official regulatory sources used.
- Remaining legal-review requirements.

## G. Conditional approvals

Explain the full condition creation, fulfillment, verification, and final approval lifecycle.

## H. SALEEM Fix

Explain:

- What correction capabilities are genuinely implemented.
- Which providers are supported.
- Whether real video generation is currently available.
- Required configuration.
- Remaining dependencies.
- Cost and quota protections.

## I. Database changes

List all new migrations and their purposes.

## J. Test results

Provide exact test results, including failures, skipped tests, and unresolved issues.

Distinguish real-provider runtime tests from synthetic or mocked tests.

## K. GitHub status

Provide commit hashes, branch name, push status, and open pull request status.

## L. Remaining limitations

Be transparent about:

- Missing media assets.
- Missing API credentials.
- Unverified regulatory rules.
- Provider restrictions.
- Features requiring additional configuration.
- Any issues discovered but not resolved.

## M. Manual testing instructions

Provide clear step-by-step instructions so I can personally repeat the complete workflow using the four primary roles.

Include the original and corrected Nada Cream advertisement scenario.

---

# Final Expectations

Do not treat this as a simple frontend styling task.

Do not deliver placeholder pages or pretend that unfinished integrations are operational.

The objective is to produce a coherent, secure, professional, and genuinely functional SALEEM V2 platform with:

- A completely redesigned advertisement creation experience.
- A completely redesigned advertisement review workspace.
- Accurate regulatory context and evidence.
- Clear role-specific responsibilities.
- A complete internal review and approval workflow.
- A complete external partner workflow.
- Functional conditional approvals.
- Professional version comparison.
- Structured collaboration.
- Reliable audit history.
- Extensible AI-assisted advertisement correction.
- A modern public landing page.
- An interactive Nada Cream sample report.

Preserve the strongest existing features while fixing the problems discovered during manual testing.

Prioritize functionality, security, clarity, and maintainability.

Begin by inspecting the existing implementation and establishing the baseline, then proceed with the actual implementation and verification.

Do not stop after providing recommendations. Deliver working changes and a truthful final report.
