import type { IssueView } from "@/components/ui";
import type { Lang, TKey } from "@/i18n";
import type { Finding, RegulatorySource, Rule, RuleCheck } from "@/lib/api/data";

/** D211: authority of the verified packs whose rules have no regulatory source row. */
const PACK_AUTHORITY: Record<string, string> = {
  "sa-gmedia-creators": "GMEDIA",
  "sa-mc-ecommerce": "MC",
  "sa-sdaia-ai": "SDAIA",
};

/** Maps DB findings + rules to the localized view model used by IssueCard and the timeline. */
export function toIssueViews(
  findings: Finding[],
  rules: Map<string, Rule>,
  lang: Lang,
  frameUrls: Map<string, string> = new Map(),
  v2?: {
    rulesById: Map<string, Rule>;
    sources: Map<string, RegulatorySource>;
    previousVersionNo?: number | null;
  },
): IssueView[] {
  return findings.map((f) => {
    const rule = (f.rule_id && v2?.rulesById.get(f.rule_id)) || rules.get(f.rule_code);
    const explanation =
      (lang === "en" ? f.explanation_en : f.explanation_ar) || f.explanation_ar || f.explanation_en;
    const ruleTitle = rule ? (lang === "en" ? rule.title_en : rule.title_ar) : f.rule_code;
    return {
      id: f.id,
      severity: f.severity,
      time: f.t_start === null ? null : Number(f.t_start),
      title: explanation || ruleTitle,
      ruleCode: f.rule_code,
      ruleTitle,
      sourceName: (lang === "en" ? rule?.source_name_en : null) || rule?.source_name || "",
      sourceUrl: rule?.source_url || null,
      evidenceType: f.evidence_type,
      evidence: f.evidence_text,
      frameUrl: f.evidence_frame_id ? (frameUrls.get(f.evidence_frame_id) ?? null) : null,
      fix: ((lang === "en" ? f.fix_en : f.fix_ar) || f.fix_ar || f.fix_en) ?? "",
      ...(v2 ? { v2: issueV2(f, rule, v2) } : {}),
    };
  });
}

function issueV2(
  f: Finding,
  rule: Rule | undefined,
  v2: { sources: Map<string, RegulatorySource>; previousVersionNo?: number | null },
): IssueView["v2"] {
  const citation = (f.citation ?? {}) as {
    article_ref?: string | null;
    source_id?: string | null;
    pack?: string | null;
    internal_policy?: boolean;
    evidence_policy_ar?: string | null;
    evidence_request_ar?: string | null;
  };
  const sourceId = citation.source_id ?? rule?.regulatory_source_id ?? null;
  const pack = citation.pack ?? rule?.pack ?? null;
  return {
    findingType: f.finding_type,
    draftRule: f.rule_draft,
    internalPolicy: citation.internal_policy === true || f.rule_code.startsWith("INT-"),
    articleRef: citation.article_ref ?? rule?.article_ref ?? null,
    authority:
      (sourceId
        ? (v2.sources.get(sourceId) as { authority?: string } | undefined)?.authority
        : null) ?? (pack ? (PACK_AUTHORITY[pack] ?? null) : null),
    verification:
      pack === "sa-system"
        ? "internal"
        : sourceId
          ? (v2.sources.get(sourceId)?.verification ?? null)
          : null,
    missingInformation: f.missing_information_ar,
    carriedFromVersion: f.carried_from_finding_id ? (v2.previousVersionNo ?? null) : null,
    evidencePolicy:
      citation.evidence_policy_ar ??
      ((rule as { evidence_policy_ar?: string | null } | undefined)?.evidence_policy_ar || null),
    evidenceRequest: citation.evidence_request_ar ?? null,
  };
}

/** i18n key for a rule-check reason code (e.g. "context:product_type" → report2.reason.context_product_type). */
export function reasonKey(reason: string | null): { key: TKey; signal?: string; code?: string } {
  if (!reason) return { key: "report2.reason.unknown" };
  if (reason.startsWith("possible_duplicate:"))
    return { key: "report2.reason.possible_duplicate", code: reason.slice(19) };
  if (reason.startsWith("trigger_absent:"))
    return { key: "report2.reason.trigger_absent", signal: reason.slice(15) };
  return { key: `report2.reason.${reason.replace(/:/g, "_")}` as TKey };
}

export interface CoverageView {
  status: "complete" | "partial";
  items: { modality: string; state: string }[];
  /** Phase 8: packs applied to the run and why. Absent on older runs. */
  packs?: {
    code: string;
    reason: string;
    include_drafts: boolean;
    applicable: number;
    not_applicable: number;
  }[];
}

/** Coverage items that explain a partial result (failed or missing modalities). */
export function coverageGaps(c: CoverageView | null): CoverageView["items"] {
  if (!c) return [];
  const bad =
    /^(transcription_failed|failed|invalid|batch_failed|pack_not_available|draft_product)/;
  return c.items.filter(
    (i) => bad.test(i.state) || (i.modality === "frames" && /^analyzed:0\//.test(i.state)),
  );
}

export function outcomeCounts(checks: Pick<RuleCheck, "outcome">[]) {
  const out = { passed: 0, failed: 0, not_applicable: 0, unable_to_verify: 0 };
  for (const c of checks) if (c.outcome in out) out[c.outcome as keyof typeof out]++;
  return out;
}

/** Timed issues first (by time), then whole-clip issues; violations before warnings at equal time. */
export function sortIssues(issues: IssueView[]): IssueView[] {
  return [...issues].sort((a, b) => {
    if (a.time === null && b.time !== null) return 1;
    if (b.time === null && a.time !== null) return -1;
    if (a.time !== b.time) return (a.time ?? 0) - (b.time ?? 0);
    return a.severity === b.severity ? 0 : a.severity === "violation" ? -1 : 1;
  });
}

export function countBySeverity(findings: { severity: string }[]) {
  return {
    violations: findings.filter((f) => f.severity === "violation").length,
    warnings: findings.filter((f) => f.severity === "warning").length,
  };
}

/** Rule codes present in the parent but absent in the current run = fixed. */
export function diffFindings(previous: Finding[], current: Finding[]) {
  const now = new Set(current.map((f) => f.rule_code));
  const before = new Set(previous.map((f) => f.rule_code));
  const seen = new Set<string>();
  const fixed = previous.filter(
    (f) => !now.has(f.rule_code) && !seen.has(f.rule_code) && seen.add(f.rule_code),
  );
  const stillOpen = current.filter((f) => before.has(f.rule_code));
  return { fixed, stillOpen };
}

/** Human-readable verification ID derived from the submission UUID: SLM-XXXX-XXXX-XXXX. */
export function verificationId(id: string): string {
  const hex = id.replace(/-/g, "").toUpperCase();
  return `SLM-${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}`;
}

export function shortHash(hash: string | null | undefined): string {
  if (!hash) return "—";
  return hash.length > 20 ? `${hash.slice(0, 10)}…${hash.slice(-8)}` : hash;
}

/** A queued check with no worker heartbeat after this long most likely never started. */
export const START_STALL_MS = 30_000;

/**
 * True when the analysis did not start: the start request failed in this session, or the check is
 * still `queued` with no heartbeat more than 30 s after it was created.
 */
export function analysisStartStalled(
  sub: { status: string; heartbeat_at: string | null; created_at: string },
  nowMs: number,
  requestFailed: boolean,
): boolean {
  if (sub.status !== "queued" || sub.heartbeat_at) return false;
  return requestFailed || nowMs - new Date(sub.created_at).getTime() > START_STALL_MS;
}

export interface CheckDuration {
  /** Length of the clip, null for text, images and documents. */
  clip: number | null;
  /** Seconds from the start of the check to its report. */
  seconds: number;
}

/** Median of comparable finished checks (clips of a similar length), or null when fewer than three exist. */
export function usualDuration(done: CheckDuration[], clip: number | null): number | null {
  const near = done
    .filter((d) => !clip || !d.clip || (d.clip >= clip / 2 && d.clip <= clip * 2))
    .map((d) => d.seconds)
    .sort((a, b) => a - b);
  if (near.length < 3) return null;
  const mid = Math.floor(near.length / 2);
  return near.length % 2 ? near[mid]! : (near[mid - 1]! + near[mid]!) / 2;
}

/** The advertisement's file was deleted by the retention rule, so a check can no longer be started or repeated. */
export const fileGone = (s: { kind?: string | null; media_deleted_at?: string | null }): boolean =>
  Boolean(s.media_deleted_at) && s.kind !== "text";

/** Grace period before a queued check that no worker ever claimed counts as never started. */
export const NOT_STARTED_GRACE_MS = 5_000;

/**
 * QA3-4: true for a check that was saved but never started (no worker ever claimed it: `attempts` 0, no heartbeat)
 * and whose start was not requested from this tab, e.g. the individual demo's sample ads. Shown as "not checked yet"
 * with a start button, never as a running check or a connection error.
 */
export function analysisNeverStarted(
  sub: {
    status: string;
    heartbeat_at: string | null;
    created_at: string;
    attempts?: number | null;
  },
  nowMs: number,
  requestFailed: boolean,
): boolean {
  if (sub.status !== "queued" || sub.heartbeat_at || (sub.attempts ?? 0) > 0 || requestFailed)
    return false;
  return nowMs - new Date(sub.created_at).getTime() > NOT_STARTED_GRACE_MS;
}

/**
 * Translates a stored pipeline error. New errors are stored as `code:<key>` tokens
 * (see backend/supabase/functions/_shared/providers/errors.ts); older rows hold plain text.
 */
export function pipelineErrorText(message: string, t: (key: TKey) => string): string {
  if (!message.startsWith("code:")) return message;
  const key = `pipelineErrors.${message.slice(5)}` as TKey;
  const text = t(key);
  return text === key ? t("pipelineErrors.pipeline_unexpected") : text;
}

// ---------------------------------------------------------------- results page (FLOW redesign, D249)

/** Rule-check outcomes counted for the light «what was checked» summary. not_evaluated / needs_human_review are never passed (D234). */
export function ruleOutcomeCounts(checks: Pick<RuleCheck, "outcome" | "reason_code">[]) {
  const m = {
    passed: 0,
    failed: 0,
    needs_human_review: 0,
    unable_to_verify: 0,
    not_evaluated: 0,
    not_applicable: 0,
    checklist: 0,
  };
  for (const c of checks) {
    if (c.reason_code === "reviewer_checklist") {
      m.checklist++;
      continue;
    }
    const o = c.outcome as keyof typeof m;
    if (o in m) m[o]++;
  }
  return m;
}

/** Where a finding appeared, from the stored location (modality, page) and evidence type. */
export type WhereKind = "speech" | "screen" | "visual" | "caption" | "page" | "text" | "details";
export function whereOf(f: {
  evidence_type: string;
  location?: unknown;
  evidence_frame_id?: string | null;
}): { kind: WhereKind; page: number | null } {
  const loc = (f.location ?? {}) as { modality?: string | null; page?: number | null };
  const page = typeof loc.page === "number" ? loc.page : null;
  if (page !== null || loc.modality === "pdf_pages") return { kind: "page", page };
  if (f.evidence_type === "transcript" || loc.modality === "audio") return { kind: "speech", page };
  if (loc.modality === "on_screen_text") return { kind: "screen", page };
  if (f.evidence_type === "frame" || loc.modality === "frames") return { kind: "visual", page };
  if (f.evidence_type === "caption" || loc.modality === "caption") return { kind: "caption", page };
  if (f.evidence_type === "metadata") return { kind: "details", page };
  return { kind: "text", page };
}

const EVIDENCE_RANK: Record<string, number> = { verified: 0, model_visual: 1, not_applicable: 1 };

/**
 * Most important first: violations before warnings, then findings whose evidence was found in the ad before
 * unverified ones, then non-advisory before advisory, then by time. Stable for equal keys.
 */
export function prioritize<
  G extends {
    severity: "violation" | "warning";
    time: number | null;
    members: { evidence_status?: string | null; advisory?: boolean | null }[];
  },
>(groups: G[]): G[] {
  const ev = (g: G) =>
    Math.min(
      ...g.members.map(
        (m) =>
          EVIDENCE_RANK[m.evidence_status ?? ""] ?? (m.evidence_status === "unverified" ? 3 : 2),
      ),
    );
  const adv = (g: G) => (g.members.every((m) => m.advisory) ? 1 : 0);
  return groups
    .map((g, i) => ({ g, i }))
    .sort(
      (a, b) =>
        (a.g.severity === b.g.severity ? 0 : a.g.severity === "violation" ? -1 : 1) ||
        ev(a.g) - ev(b.g) ||
        adv(a.g) - adv(b.g) ||
        (a.g.time ?? Infinity) - (b.g.time ?? Infinity) ||
        a.i - b.i,
    )
    .map((x) => x.g);
}

/** Authority gaps and sector mismatch recorded by the run (D213/D217): relevant authorities without approved rules. */
export function runAuthorityNotes(stepOutputs: unknown): {
  gaps: string[];
  mismatch: string[];
  selected: string | null;
  authorities: { authority: string; status: string; relevant: boolean }[];
} {
  const a = (stepOutputs as { authorities?: unknown } | null)?.authorities as
    | {
        selected_sector?: string | null;
        sector_mismatch?: string[];
        authorities?: { authority: string; status: string; relevant: boolean }[];
      }
    | null
    | undefined;
  const list = a?.authorities ?? [];
  return {
    gaps: list
      .filter((x) => x.relevant && x.status === "insufficient_coverage")
      .map((x) => x.authority),
    mismatch: a?.sector_mismatch ?? [],
    selected: a?.selected_sector ?? null,
    authorities: list,
  };
}

/** Splits a text around quoted evidence so the checked text can highlight where each issue appeared. */
export function highlightSpans(
  text: string,
  quotes: { id: string; quote: string; severity: "violation" | "warning" }[],
): { text: string; id?: string; severity?: "violation" | "warning" }[] {
  const marks: { start: number; end: number; id: string; severity: "violation" | "warning" }[] = [];
  for (const q of quotes) {
    const needle = q.quote.trim();
    if (needle.length < 3) continue;
    const at = text.indexOf(needle);
    if (at < 0) continue;
    const end = at + needle.length;
    if (marks.some((m) => at < m.end && end > m.start)) continue;
    marks.push({ start: at, end, id: q.id, severity: q.severity });
  }
  marks.sort((a, b) => a.start - b.start);
  const out: { text: string; id?: string; severity?: "violation" | "warning" }[] = [];
  let pos = 0;
  for (const m of marks) {
    if (m.start > pos) out.push({ text: text.slice(pos, m.start) });
    out.push({ text: text.slice(m.start, m.end), id: m.id, severity: m.severity });
    pos = m.end;
  }
  if (pos < text.length) out.push({ text: text.slice(pos) });
  return out;
}
