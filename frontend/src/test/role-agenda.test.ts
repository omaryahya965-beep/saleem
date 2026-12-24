import { describe, expect, it } from "vitest";
import { homeKind, recentDecisions, roleAgenda, type AgendaRow } from "@/features/org/roleAgenda";
import { ORG_ROLES } from "@/lib/permissions";

const ME = "me";
const NOW = new Date("2026-11-29T12:00:00Z");
/** Long enough that only the deadlines below decide; the review period has its own test. */
const SLA = { review_sla_business_days: 30, weekend_days: [5, 6] };
let n = 0;
const row = (p: Partial<AgendaRow>): AgendaRow => ({
  id: `p${++n}`,
  title: `Ad ${n}`,
  review_status: "pending_review",
  assigned_reviewer_id: null,
  owner_id: "other",
  escalated_to: null,
  deadline_at: null,
  submitted_at: "2026-11-20T00:00:00Z",
  first_decision_at: null,
  updated_at: `2026-11-2${n % 9}T00:00:00Z`,
  ...p,
});

const ROWS = [
  row({ title: "late", deadline_at: "2026-11-28T00:00:00Z", assigned_reviewer_id: ME }),
  row({ title: "unassigned" }),
  row({
    title: "escalated",
    review_status: "escalated",
    assigned_reviewer_id: "r2",
    escalated_to: ME,
  }),
  row({ title: "in review", review_status: "in_review", assigned_reviewer_id: ME }),
  row({
    title: "resubmitted",
    review_status: "pending_review",
    assigned_reviewer_id: ME,
    first_decision_at: "2026-11-25T00:00:00Z",
  }),
  row({ title: "verify", review_status: "conditionally_approved", assigned_reviewer_id: ME }),
  row({
    title: "my changes",
    review_status: "changes_requested",
    owner_id: ME,
    first_decision_at: "2026-11-26T00:00:00Z",
  }),
  row({ title: "my draft", review_status: "draft", owner_id: ME }),
  row({
    title: "my approved",
    review_status: "approved",
    owner_id: ME,
    first_decision_at: "2026-11-27T00:00:00Z",
    updated_at: "2026-11-28T10:00:00Z",
  }),
];
const titles = (role: (typeof ORG_ROLES)[number]) =>
  roleAgenda(role, ROWS, ME, SLA, NOW).items.map((i) => `${i.reason}:${i.row.title}`);

describe("organisation home agenda (one prioritised list per role)", () => {
  it("every role has a home kind", () => {
    for (const r of ORG_ROLES) expect(homeKind(r)).toBeTruthy();
    expect(homeKind("external_reviewer")).toBe("externalReviewer");
  });

  it("managers see overdue first, then unassigned, escalated and awaiting; each ad once", () => {
    expect(titles("compliance_lead")).toEqual([
      "overdue:late",
      "unassigned:unassigned",
      "escalated:escalated",
      "awaiting:in review",
      "awaiting:resubmitted",
    ]);
    const a = roleAgenda("owner", ROWS, ME, SLA, NOW);
    expect(a.reasons).toEqual([
      { reason: "overdue", n: 1 },
      { reason: "unassigned", n: 1 },
      { reason: "escalated", n: 1 },
      { reason: "awaiting", n: 2 },
    ]);
  });

  it("a reviewer sees only cases assigned to them", () => {
    expect(titles("reviewer")).toEqual([
      "overdue:late",
      "resubmitted:resubmitted",
      "assigned:in review",
      "verify:verify",
    ]);
  });

  it("legal sees only escalations addressed to them", () => {
    expect(titles("legal")).toEqual(["legalOpen:escalated"]);
  });

  it("creators and partners see their own ads that need action", () => {
    expect(titles("creator")).toEqual(["changes:my changes", "drafts:my draft"]);
    expect(titles("external_uploader")).toEqual(titles("creator"));
    expect(recentDecisions(ROWS, ME).map((r) => r.title)).toEqual(["my approved", "my changes"]);
  });

  it("the viewer reads the latest decisions; the external reviewer gets no list", () => {
    expect(titles("viewer").every((x) => x.startsWith("decided:"))).toBe(true);
    expect(titles("viewer")).toHaveLength(3);
    expect(roleAgenda("external_reviewer", ROWS, ME, SLA, NOW)).toEqual({ reasons: [], items: [] });
  });

  it("nothing is counted that is not in the list", () => {
    for (const r of ORG_ROLES) {
      const a = roleAgenda(r, ROWS, ME, SLA, NOW);
      expect(
        a.reasons.reduce((s, x) => s + x.n, 0),
        r,
      ).toBe(a.items.length);
    }
  });
});
