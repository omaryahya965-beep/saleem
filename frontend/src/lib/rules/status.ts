// C6 (docs/transformation/CONTRACTS.md): the frontend mirror of the canonical rule lifecycle (C3). It must give the
// same answer as the SQL `public.rule_effective_status(...)` and the engine's `_shared/rules/status.ts`. This is the
// only place in the frontend that decides whether a rule is in force; every rulebook surface and coverage number uses it.
import type { TKey } from "@/i18n";

export const EFFECTIVE_STATUSES = [
  "applied",
  "applied_illustrative",
  "advisory",
  "system",
  "legal_review",
  "draft",
  "archived",
  "inactive",
] as const;
export type EffectiveStatus = (typeof EFFECTIVE_STATUSES)[number];

/** System packs: SALEEM's own checks (the INTERNAL authority), never regulations. */
export const SYSTEM_PACKS: ReadonlySet<string> = new Set(["sa-system", "saleem-system"]);

/** The four columns the lifecycle depends on (a `rules` row satisfies this). */
export interface RuleStatusFields {
  is_active: boolean | null;
  review_state: string | null;
  legal_status: string | null;
  pack: string | null;
}

/**
 * The C3 table, in its order:
 * inactive → archived → draft → legal_review → (active:) system → applied_illustrative → applied; advisory.
 * Unknown review states are treated as drafts, and an active rule whose legal status is not `legally_reviewed` is
 * illustrative: a rule is never presented as legally reviewed unless its row says so.
 */
export function effectiveStatus(rule: RuleStatusFields): EffectiveStatus {
  if (rule.is_active === false) return "inactive";
  switch (rule.review_state) {
    case "archived":
      return "archived";
    case "legal_review":
      return "legal_review";
    case "advisory":
      return "advisory";
    case "active":
      if (rule.pack && SYSTEM_PACKS.has(rule.pack)) return "system";
      return rule.legal_status === "legally_reviewed" ? "applied" : "applied_illustrative";
    default:
      return "draft";
  }
}

/** Whether the engine evaluates rules in this status (advisory findings are capped at a warning). */
export function isEvaluated(status: EffectiveStatus): boolean {
  return (
    status === "applied" ||
    status === "applied_illustrative" ||
    status === "system" ||
    status === "advisory"
  );
}

/** Badge variant for a status (always shown with its text label, never colour alone). */
export type StatusTone = "green" | "amber" | "neutral" | "outline";
export function statusTone(status: EffectiveStatus): StatusTone {
  switch (status) {
    case "applied":
    case "applied_illustrative":
      return "green";
    case "advisory":
      return "amber";
    case "system":
    case "legal_review":
      return "neutral";
    default:
      return "outline";
  }
}

/**
 * Coverage bucket of a status, for the «applied / advisory / not yet applied» counts. System checks are not a
 * regulation and archived or inactive rules are not part of the rulebook's coverage.
 */
export type CoverageBucket = "applied" | "advisory" | "notApplied" | "excluded";
export function coverageBucket(status: EffectiveStatus): CoverageBucket {
  if (status === "applied" || status === "applied_illustrative") return "applied";
  if (status === "advisory") return "advisory";
  if (status === "draft" || status === "legal_review") return "notApplied";
  return "excluded";
}

/** The highest severity a finding of this rule can have (C3: advisory findings never exceed a warning). */
export function effectiveSeverity(status: EffectiveStatus, defaultSeverity: string): string {
  return status === "advisory" ? "warning" : defaultSeverity;
}

export const statusLabelKey = (s: EffectiveStatus) => `rb.status.${s}` as TKey;
export const statusHintKey = (s: EffectiveStatus) => `rb.statusHint.${s}` as TKey;
