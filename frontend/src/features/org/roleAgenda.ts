// The organisation home's «needs your attention» list (FE redesign). One prioritised list per role, computed from
// the advertisements the caller can read (RLS already scopes the rows to the active organisation and, for creators
// and partners, to their own ads). Pure: no fetching, no invented number.
import type { OrgRole } from "@/lib/permissions";
import { isOverdue, type ReviewSla } from "@/lib/overdue";

export interface AgendaRow {
  id: string;
  title: string;
  review_status: string;
  assigned_reviewer_id: string | null;
  owner_id: string | null;
  escalated_to: string | null;
  deadline_at: string | null;
  submitted_at: string | null;
  first_decision_at: string | null;
  updated_at: string;
}

export type AgendaReason =
  | "overdue"
  | "unassigned"
  | "escalated"
  | "awaiting"
  | "resubmitted"
  | "assigned"
  | "verify"
  | "legalOpen"
  | "changes"
  | "conditional"
  | "drafts"
  | "decided";

export interface AgendaItem {
  row: AgendaRow;
  reason: AgendaReason;
}
export interface Agenda {
  /** The role's categories in priority order, with how many rows fall in each (an item counts once, in its first). */
  reasons: { reason: AgendaReason; n: number }[];
  items: AgendaItem[];
}

/** The four kinds of home: what the role is responsible for. */
export type HomeKind = "manager" | "reviewer" | "legal" | "maker" | "viewer" | "externalReviewer";
export function homeKind(role: OrgRole): HomeKind {
  if (role === "owner" || role === "admin" || role === "compliance_lead") return "manager";
  if (role === "reviewer") return "reviewer";
  if (role === "legal") return "legal";
  if (role === "creator" || role === "external_uploader") return "maker";
  if (role === "viewer") return "viewer";
  return "externalReviewer";
}

const OPEN = new Set(["pending_review", "in_review", "escalated"]);
const DECIDED = new Set(["approved", "rejected", "changes_requested", "conditionally_approved"]);

const REASONS: Record<HomeKind, AgendaReason[]> = {
  manager: ["overdue", "unassigned", "escalated", "awaiting"],
  reviewer: ["overdue", "resubmitted", "assigned", "verify"],
  legal: ["legalOpen"],
  maker: ["changes", "conditional", "drafts"],
  viewer: ["decided"],
  externalReviewer: [],
};

export function roleAgenda(
  role: OrgRole,
  rows: AgendaRow[],
  me: string,
  /** The organisation's review period: «overdue» means the same here and in the review queue. */
  sla: ReviewSla | null,
  now: Date = new Date(),
): Agenda {
  const kind = homeKind(role);
  const late = (r: AgendaRow) => isOverdue(r, sla, now);
  const mine = (r: AgendaRow) => r.assigned_reviewer_id === me;
  const own = (r: AgendaRow) => r.owner_id === me;
  const test: Record<AgendaReason, (r: AgendaRow) => boolean> = {
    overdue: (r) => late(r) && (kind !== "reviewer" || mine(r)),
    unassigned: (r) => OPEN.has(r.review_status) && !r.assigned_reviewer_id,
    escalated: (r) => r.review_status === "escalated",
    awaiting: (r) => OPEN.has(r.review_status),
    resubmitted: (r) => mine(r) && OPEN.has(r.review_status) && Boolean(r.first_decision_at),
    assigned: (r) => mine(r) && OPEN.has(r.review_status),
    verify: (r) => mine(r) && r.review_status === "conditionally_approved",
    legalOpen: (r) => r.escalated_to === me && r.review_status === "escalated",
    changes: (r) => own(r) && r.review_status === "changes_requested",
    conditional: (r) => own(r) && r.review_status === "conditionally_approved",
    drafts: (r) => own(r) && r.review_status === "draft",
    decided: (r) => DECIDED.has(r.review_status),
  };
  const order = REASONS[kind];
  const items: AgendaItem[] = [];
  const seen = new Set<string>();
  for (const reason of order)
    for (const row of rows)
      if (!seen.has(row.id) && test[reason](row)) {
        seen.add(row.id);
        items.push({ row, reason });
      }
  const rank = (i: AgendaItem) => order.indexOf(i.reason);
  const due = (i: AgendaItem) => i.row.deadline_at ?? "9999";
  items.sort((a, b) =>
    kind === "viewer"
      ? b.row.updated_at.localeCompare(a.row.updated_at)
      : rank(a) - rank(b) || due(a).localeCompare(due(b)),
  );
  return {
    reasons: order.map((reason) => ({
      reason,
      n: items.filter((i) => i.reason === reason).length,
    })),
    items,
  };
}

/** Recent decisions on the caller's own advertisements (creators and partners). */
export function recentDecisions(rows: AgendaRow[], me: string, limit = 5): AgendaRow[] {
  return rows
    .filter((r) => r.owner_id === me && r.first_decision_at && DECIDED.has(r.review_status))
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .slice(0, limit);
}
