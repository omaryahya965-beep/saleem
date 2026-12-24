// «Overdue» means the same in the review queue, on the home, in its counters (SQL: pgTAP p28, same dates) and on the ad.
import { describe, expect, it } from "vitest";
import { adOverdue, businessDaysBetween, isOverdue } from "@/lib/overdue";
import { roleAgenda, type AgendaRow } from "@/features/org/roleAgenda";

const SLA = { review_sla_business_days: 3, weekend_days: [5, 6] };
const row = (p: Partial<AgendaRow>): AgendaRow => ({
  id: "p1",
  title: "Ad",
  review_status: "in_review",
  assigned_reviewer_id: "me",
  owner_id: "other",
  escalated_to: null,
  deadline_at: null,
  submitted_at: "2026-11-15T09:00:00Z",
  first_decision_at: null,
  updated_at: "2026-11-15T09:00:00Z",
  ...p,
});

describe("overdue", () => {
  it("counts working days Sun–Thu on Riyadh dates, whatever the reader's time zone", () => {
    const days = (a: string, b: string) => businessDaysBetween(new Date(a), new Date(b));
    expect(days("2026-11-15T09:00:00Z", "2026-11-18T09:00:00Z")).toBe(3);
    expect(days("2026-11-15T09:00:00Z", "2026-11-22T09:00:00Z")).toBe(5);
    expect(days("2026-11-15T20:59:00Z", "2026-11-15T21:00:00Z")).toBe(1);
    expect(days("2026-11-19T00:00:00Z", "2026-11-22T00:00:00Z")).toBe(1); // Thursday → Sunday
    expect(days("2026-11-22T00:00:00Z", "2026-11-19T00:00:00Z")).toBe(0);
  });
  it("is a deadline that passed or a wait longer than the organisation's own review period", () => {
    const sunday = new Date("2026-11-22T09:00:00Z");
    expect(isOverdue(row({}), SLA, new Date("2026-11-18T09:00:00Z"))).toBe(false);
    expect(isOverdue(row({}), SLA, sunday)).toBe(true);
    expect(isOverdue(row({}), { ...SLA, review_sla_business_days: 10 }, sunday)).toBe(false);
    expect(isOverdue(row({}), null, sunday)).toBe(true); // settings not readable: the table's defaults
    const late = row({ submitted_at: null, deadline_at: "2026-11-01T00:00:00Z" });
    expect(isOverdue(late, SLA, sunday)).toBe(true);
  });
  it("only while the review is open: not after a decision, not while the maker has it", () => {
    const old = { submitted_at: "2026-10-01T00:00:00Z", deadline_at: "2026-10-05T00:00:00Z" };
    for (const s of ["draft", "changes_requested", "approved", "rejected", "due_for_rereview"])
      expect(isOverdue(row({ ...old, review_status: s }), SLA)).toBe(false);
    // The ad's own page still warns its maker that the deadline has passed, never about the review period.
    expect(adOverdue(row({ ...old, review_status: "changes_requested" }), SLA)).toBe(true);
    expect(
      adOverdue(row({ ...old, deadline_at: null, review_status: "changes_requested" }), SLA),
    ).toBe(false);
    expect(adOverdue(row({ ...old, review_status: "approved" }), SLA)).toBe(false);
  });
  it("the home lists exactly the advertisements the queue marks", () => {
    const now = new Date("2026-11-22T09:00:00Z");
    const rows = [
      row({ id: "waited" }),
      row({ id: "deadline", submitted_at: now.toISOString(), deadline_at: "2026-11-20T00:00:00Z" }),
      row({ id: "fresh", submitted_at: now.toISOString() }),
      row({ id: "decided", review_status: "approved" }),
    ];
    const queue = rows.filter((r) => isOverdue(r, SLA, now)).map((r) => r.id);
    for (const role of ["owner", "admin", "compliance_lead", "reviewer"] as const) {
      const agenda = roleAgenda(role, rows, "me", SLA, now);
      const home = agenda.items.filter((i) => i.reason === "overdue").map((i) => i.row.id);
      expect(home.sort()).toEqual([...queue].sort());
      expect(agenda.reasons.find((r) => r.reason === "overdue")?.n).toBe(2);
    }
  });
});
