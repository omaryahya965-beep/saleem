// v2 human review: state-machine RPCs, finding responses, queue, history and audit log.
// Every state change goes through a SECURITY DEFINER RPC; the client never writes review fields.
import { useQuery } from "@tanstack/react-query";
import type { Database, Json } from "@/types/supabase";
import { supabase } from "@/lib/supabase";
import { allRows } from "./allRows";
import type { GroupableFinding } from "@/features/reports/grouping";
import { ApiError } from "./data";
import { dbErrorCode, type Promotion } from "./promotions";

type Tables = Database["public"]["Tables"];
export type ReviewDecision = Tables["review_decisions"]["Row"];
export type ReviewEvent = Tables["review_events"]["Row"];
export type FindingResponse = Tables["finding_responses"]["Row"];
export type RejectionReason = Tables["rejection_reasons"]["Row"];
export type DecisionKind = "approve" | "conditional_approve" | "request_changes" | "reject";
export type ResponseAction =
  | "agree_will_action"
  | "correction_done"
  | "dispute"
  | "request_guidance"
  | "provide_evidence"
  | "reply"
  | "agree_please_action"
  | "not_required"
  | "dismiss"
  | "evidence_required"
  | "correction_verified"
  | "clarification_required";

/** Marketer / partner answers (D172). */
export const UPLOADER_ACTIONS: ResponseAction[] = [
  "agree_will_action",
  "correction_done",
  "dispute",
  "request_guidance",
  "provide_evidence",
];
/** Reviewer assessments (D172). */
export const REVIEWER_ACTIONS: ResponseAction[] = [
  "agree_please_action",
  "not_required",
  "dismiss",
  "evidence_required",
  "correction_verified",
  "clarification_required",
];
/** Mirrors respond_finding: these need an explanation. */
export const COMMENT_REQUIRED = new Set<ResponseAction>([
  "dispute",
  "request_guidance",
  "provide_evidence",
  "not_required",
  "dismiss",
  "evidence_required",
  "clarification_required",
  "reply",
]);

function check<T>(res: {
  data: T;
  error: { message: string; code?: string } | null;
}): NonNullable<T> {
  if (res.error) throw Object.assign(ApiError.from(res.error), { sqlCode: res.error.code });
  return res.data as NonNullable<T>;
}

/** i18n key under review.preflight for an RPC error or a preflight reason (`missing_uploader_responses:3`). */
export function preflightKey(reasonOrError: unknown): { key: string; n?: number } {
  const raw =
    typeof reasonOrError === "string" ? reasonOrError : (dbErrorCode(reasonOrError) ?? "generic");
  const [key, n] = raw.split(":");
  return { key: key || "generic", n: n ? Number(n) : undefined };
}

export interface Preflight {
  ok: boolean;
  reasons: string[];
  /** can_decide: approval / conditional approval may still be blocked (D173). */
  approveOk?: boolean;
  approveBlockers?: string[];
  /** can_submit: findings without an uploader answer, and whether an explanation is then required (D172). */
  unanswered?: number;
  explanationRequired?: boolean;
}
const asPreflight = (j: Json): Preflight => {
  const o = (j ?? {}) as {
    ok?: boolean;
    reasons?: string[];
    approve_ok?: boolean;
    approve_blockers?: string[];
    unanswered?: number;
    explanation_required?: boolean;
  };
  return {
    ok: Boolean(o.ok),
    reasons: o.reasons ?? [],
    approveOk: o.approve_ok,
    approveBlockers: o.approve_blockers ?? [],
    unanswered: o.unanswered ?? 0,
    explanationRequired: o.explanation_required,
  };
};

/** Emails the in-app notifications a review action created (fire and forget; failures are logged server-side). */
export function notifyReview(promotionId: string) {
  void supabase.functions
    .invoke("review-notify", { body: { promotion_id: promotionId } })
    .catch(() => {});
}

export const canSubmit = async (pid: string, note?: string, ackFailed = false) =>
  asPreflight(
    check(
      await supabase.rpc("can_submit", { _pid: pid, _note: note ?? null, _ack_failed: ackFailed }),
    ),
  );
export const canDecide = async (pid: string) =>
  asPreflight(check(await supabase.rpc("can_decide", { _pid: pid })));

async function act(
  pid: string,
  call: PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>,
) {
  check(await call);
  notifyReview(pid);
}
export const submitPromotion = (pid: string, note: string, ackFailed: boolean) =>
  act(
    pid,
    supabase.rpc("submit_promotion", { _pid: pid, _note: note || null, _ack_failed: ackFailed }),
  );
export const openReview = (pid: string) => act(pid, supabase.rpc("open_review", { _pid: pid }));
export const assignReviewer = (pid: string, user: string) =>
  act(pid, supabase.rpc("assign_reviewer", { _pid: pid, _user: user }));
export const decidePromotion = (
  pid: string,
  d: {
    decision: DecisionKind;
    reasonIds: string[];
    reasonOther: string;
    condition: string;
    comment: string;
    conditions?: ConditionInput[];
  },
) =>
  act(
    pid,
    supabase.rpc("decide_promotion", {
      _pid: pid,
      _decision: d.decision,
      _reason_ids: d.reasonIds,
      _reason_other: d.reasonOther || null,
      _condition: d.condition || null,
      _comment: d.comment || null,
      _conditions: (d.conditions ?? []).map((c) => ({
        description: c.description.trim(),
        required_action: c.requiredAction?.trim() || null,
        evidence_required: Boolean(c.evidenceRequired),
        responsible_user_id: c.responsibleUserId || null,
        due_on: c.dueOn || null,
      })) as unknown as Json,
    }),
  );

// ---- Structured conditional approval (D175) ----
export interface ConditionInput {
  description: string;
  requiredAction?: string;
  evidenceRequired?: boolean;
  responsibleUserId?: string | null;
  dueOn?: string | null;
}
export type ApprovalCondition = Tables["approval_conditions"]["Row"];
export type ConditionStatus = "open" | "submitted" | "verified" | "more_evidence" | "rejected";
export async function fetchConditions(pid: string): Promise<ApprovalCondition[]> {
  return check(
    await supabase
      .from("approval_conditions")
      .select("*")
      .eq("promotion_id", pid)
      .order("created_at")
      .order("position"),
  ) as ApprovalCondition[];
}
export const saveConditionResponse = async (
  id: string,
  note: string,
  links: string[],
  paths: string[] = [],
) =>
  check(
    await supabase.rpc("save_condition_response", {
      _id: id,
      _note: note,
      _links: links,
      _paths: paths,
    }),
  );
export const submitConditions = (pid: string) =>
  act(pid, supabase.rpc("submit_conditions", { _pid: pid }));
export const verifyCondition = async (
  id: string,
  verdict: Exclude<ConditionStatus, "open" | "submitted">,
  note: string,
) =>
  check(
    await supabase.rpc("verify_condition", { _id: id, _verdict: verdict, _note: note || null }),
  );
export const finalizeConditional = (pid: string, comment: string) =>
  act(pid, supabase.rpc("finalize_conditional_approval", { _pid: pid, _comment: comment || null }));

export interface EligibleReviewer {
  user_id: string;
  display_name: string | null;
  email: string | null;
  role: string;
  open_cases: number;
}
/** Owner / admin / compliance lead only (server-enforced); never the uploader. */
export const eligibleReviewers = async (pid: string) =>
  check(await supabase.rpc("eligible_reviewers", { _pid: pid })) as unknown as EligibleReviewer[];
export const escalatePromotion = (pid: string, legalUser: string, question: string) =>
  act(
    pid,
    supabase.rpc("escalate_promotion", { _pid: pid, _legal_user: legalUser, _question: question }),
  );
export const respondEscalation = (pid: string, response: string) =>
  act(pid, supabase.rpc("respond_escalation", { _pid: pid, _response: response }));
export const archivePromotion = (pid: string, reason: string) =>
  act(pid, supabase.rpc("archive_promotion", { _pid: pid, _reason: reason }));
export const respondFinding = async (finding: string, action: ResponseAction, comment: string) =>
  check(
    await supabase.rpc("respond_finding", {
      _finding: finding,
      _action: action,
      _comment: comment || null,
    }),
  );
export const verifyChain = async (pid: string) => {
  const j = check(await supabase.rpc("verify_decision_chain", { _pid: pid })) as {
    valid?: boolean;
    broken_at?: string | null;
  };
  return { valid: Boolean(j.valid), brokenAt: j.broken_at ?? null };
};

export async function fetchResponses(submissionId: string): Promise<FindingResponse[]> {
  return check(
    await supabase
      .from("finding_responses")
      .select("*")
      .eq("submission_id", submissionId)
      .order("created_at"),
  ) as FindingResponse[];
}
export async function fetchReasons(orgId: string | null): Promise<RejectionReason[]> {
  let q = supabase
    .from("rejection_reasons")
    .select("*")
    .eq("kind", "promotion")
    .eq("archived", false)
    .order("sort_order");
  q = orgId ? q.or(`org_id.is.null,org_id.eq.${orgId}`) : q.is("org_id", null);
  return check(await q) as RejectionReason[];
}
export async function fetchMembers(orgId: string) {
  return check(
    await supabase
      .from("org_members")
      .select("user_id, role, display_name, email, can_accept_risk")
      .eq("org_id", orgId),
  ) as {
    user_id: string;
    role: string;
    display_name: string | null;
    email: string | null;
    can_accept_risk: boolean;
  }[];
}

export interface HistoryBundle {
  events: ReviewEvent[];
  decisions: ReviewDecision[];
  shareReviews: {
    id: string;
    decision: string;
    comment: string | null;
    reviewer_name: string | null;
    created_at: string;
  }[];
}
export async function fetchHistory(pid: string, versionIds: string[]): Promise<HistoryBundle> {
  const [events, decisions, shares] = await Promise.all([
    supabase.from("review_events").select("*").eq("promotion_id", pid).order("created_at"),
    supabase.from("review_decisions").select("*").eq("promotion_id", pid).order("created_at"),
    versionIds.length
      ? supabase
          .from("share_reviews")
          .select("*")
          .in("submission_id", versionIds)
          .order("created_at")
      : Promise.resolve({ data: [], error: null }),
  ]);
  return {
    events: check(events) as ReviewEvent[],
    decisions: check(decisions) as ReviewDecision[],
    shareReviews: ((shares.data ?? []) as Record<string, unknown>[]).map((r) => ({
      id: r["id"] as string,
      decision: r["decision"] as string,
      comment: (r["comment"] as string | null) ?? null,
      reviewer_name: ((r["reviewer_name"] ?? r["name"]) as string | null) ?? null,
      created_at: r["created_at"] as string,
    })),
  };
}

export const QUEUE_STATUSES = [
  "pending_review",
  "in_review",
  "escalated",
  "due_for_rereview",
] as const;
export interface QueueBundle {
  items: Promotion[];
  products: Map<string, { name_ar: string; name_en: string | null }>;
  campaigns: Map<string, string>;
  /** Display names of the organisation members the caller may read. */
  people: Map<string, string>;
  /** The current version of each advertisement, by version id. */
  versions: Map<
    string,
    { version_no: number | null; user_id: string; overall_status: string | null }
  >;
  /** Findings of the current version's latest run, by version id. */
  findings: Map<string, GroupableFinding[]>;
  sla: { org_id: string; review_sla_business_days: number; weekend_days: number[] }[];
}

/**
 * Open reviews with everything a row shows, in one round trip of three reads (it was a chain of three: the queue, then
 * products, campaigns, members, versions, runs and settings, then findings). RLS decides every row, embedded or not;
 * members and settings are read without a filter because RLS already limits them to the caller's organisations.
 */
export async function fetchQueue(): Promise<QueueBundle> {
  type Row = Promotion & {
    product: { id: string; name_ar: string; name_en: string | null } | null;
    campaign: { id: string; name: string } | null;
    current: {
      id: string;
      version_no: number | null;
      user_id: string;
      overall_status: string | null;
      analysis_runs: { findings: GroupableFinding[] }[];
    } | null;
  };
  const [rows, members, settings] = await Promise.all([
    // Every open review: one left out would be missing from its reviewer's own list, not only from the counters.
    allRows<Row>(
      (from, to) =>
        supabase
          .from("promotions")
          .select(
            "*, product:products!promotions_product_fk(id, name_ar, name_en), campaign:campaigns!promotions_campaign_id_fkey(id, name), current:submissions!promotions_current_version_fk(id, version_no, user_id, overall_status, analysis_runs(started_at, findings!findings_run_id_fkey(id, run_id, severity, submission_id, rule_code, finding_type, evidence_type, evidence_text, explanation_ar, t_start)))",
          )
          .in("review_status", [...QUEUE_STATUSES])
          .not("org_id", "is", null)
          .order("started_at", { referencedTable: "current.analysis_runs", ascending: false })
          .limit(1, { referencedTable: "current.analysis_runs" })
          .order("id")
          .range(from, to) as unknown as PromiseLike<{
          data: Row[] | null;
          error: { message: string } | null;
        }>,
    ),
    supabase.from("org_members").select("user_id, display_name, email"),
    supabase.from("org_settings").select("org_id, review_sla_business_days, weekend_days"),
  ]);
  const out: QueueBundle = {
    items: [],
    products: new Map(),
    campaigns: new Map(),
    people: new Map((members.data ?? []).map((m) => [m.user_id, m.display_name || m.email || "—"])),
    versions: new Map(),
    findings: new Map(),
    sla: (settings.data ?? []) as QueueBundle["sla"],
  };
  for (const { product, campaign, current, ...p } of rows) {
    out.items.push(p as Promotion);
    if (product) out.products.set(product.id, product);
    if (campaign) out.campaigns.set(campaign.id, campaign.name);
    if (current) {
      const { analysis_runs: runs, ...version } = current;
      out.versions.set(current.id, version);
      // As before: no entry (shown as «—») when the latest run has no finding.
      if (runs[0]?.findings.length) out.findings.set(current.id, runs[0].findings);
    }
  }
  return out;
}

/** Business days (Sun–Thu by default) between two dates, used for the SLA overdue badge. */
export function businessDaysBetween(from: Date, to: Date, weekend: number[] = [5, 6]): number {
  let n = 0;
  const d = new Date(from);
  d.setHours(0, 0, 0, 0);
  const end = new Date(to);
  end.setHours(0, 0, 0, 0);
  while (d < end) {
    d.setDate(d.getDate() + 1);
    if (!weekend.includes(d.getDay())) n++;
  }
  return n;
}
export function isOverdue(
  p: Pick<Promotion, "deadline_at" | "submitted_at">,
  slaDays: number,
  now = new Date(),
  weekend?: number[],
): boolean {
  if (p.deadline_at && new Date(p.deadline_at) < now) return true;
  return Boolean(
    p.submitted_at && businessDaysBetween(new Date(p.submitted_at), now, weekend) > slaDays,
  );
}

export interface AuditFilters {
  orgId: string;
  eventType?: string;
  from?: string;
  to?: string;
}
function auditPage(f: AuditFilters, from: number, to: number) {
  let q = supabase
    .from("review_events")
    .select("*")
    .eq("org_id", f.orgId)
    .order("created_at", { ascending: false })
    .order("id")
    .range(from, to);
  if (f.eventType) q = q.eq("event_type", f.eventType);
  if (f.from) q = q.gte("created_at", f.from);
  if (f.to) q = q.lte("created_at", `${f.to}T23:59:59`);
  return q;
}
/** The newest events, for the page. */
export const AUDIT_SHOWN = 1000;
/** The roles the navigation gives /audit. */
export const AUDIT_ROLES = ["owner", "admin", "compliance_lead", "viewer"];
export const fetchAudit = async (f: AuditFilters) =>
  check(await auditPage(f, 0, AUDIT_SHOWN - 1)) as ReviewEvent[];
/** Every matching event, for the export: a compliance file must never end early without saying so. */
export const fetchWholeAudit = (f: AuditFilters) =>
  allRows<ReviewEvent>((from, to) => auditPage(f, from, to));

/** CSV with a UTF-8 BOM (Excel shows Arabic correctly). Values are quoted; formulas are neutralised. */
export function toCsv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return "﻿";
  const cols = Object.keys(rows[0]!);
  const cell = (v: unknown) => {
    let s =
      v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
    if (/^[=+\-@]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  return (
    "﻿" +
    [cols.map(cell).join(","), ...rows.map((r) => cols.map((c) => cell(r[c])).join(","))].join(
      "\r\n",
    )
  );
}

export const rk = {
  history: (pid: string) => ["review-history", pid] as const,
  responses: (sid: string) => ["finding-responses", sid] as const,
  queue: ["review-queue"] as const,
  reasons: (orgId: string | null) => ["rejection-reasons", orgId] as const,
  members: (orgId: string) => ["org-members", orgId] as const,
  conditions: (pid: string) => ["approval-conditions", pid] as const,
  eligible: (pid: string) => ["eligible-reviewers", pid] as const,
};
export const useResponses = (sid: string | null | undefined) =>
  useQuery({
    queryKey: rk.responses(sid ?? ""),
    queryFn: () => fetchResponses(sid!),
    enabled: Boolean(sid),
  });
export const useMembers = (orgId: string | null | undefined) =>
  useQuery({
    queryKey: rk.members(orgId ?? ""),
    queryFn: () => fetchMembers(orgId!),
    enabled: Boolean(orgId),
  });
export const useReasons = (orgId: string | null) =>
  useQuery({ queryKey: rk.reasons(orgId), queryFn: () => fetchReasons(orgId) });
