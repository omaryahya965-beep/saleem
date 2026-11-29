// C3 effective rule status, computed identically in SQL (public.rule_effective_status), here (the engine) and in the
// frontend (frontend/src/lib/rules/status.ts). No other code decides whether a rule is in force.
//
// | status               | condition                                         | evaluated | findings                         |
// | inactive             | is_active = false                                 | no        | —                                |
// | archived             | review_state archived                             | no        | —                                |
// | draft                | review_state draft                                | no        | —                                |
// | legal_review         | review_state legal_review                         | no        | —                                |
// | advisory             | review_state advisory                             | yes       | advisory = true, at most warning |
// | system               | active, pack is a SALEEM system pack              | yes       | normal                           |
// | applied              | active, legal_status legally_reviewed             | yes       | normal                           |
// | applied_illustrative | active, otherwise (illustrative_pending_review)   | yes       | normal, labelled illustrative    |

export type EffectiveStatus = "inactive" | "archived" | "draft" | "legal_review" | "advisory" | "system" | "applied" | "applied_illustrative";

/** SALEEM's own checks (the INTERNAL authority). The seeded pack code is `sa-system`; C3 names it `saleem-system`. */
export const SYSTEM_PACKS = new Set(["sa-system", "saleem-system"]);

export interface StatusInput {
  review_state: string | null | undefined;
  /** Absent means active (rules are loaded with is_active = true). */
  is_active?: boolean | null;
  legal_status?: string | null;
  pack?: string | null;
}

export function effectiveStatus(r: StatusInput): EffectiveStatus {
  if (r.is_active === false) return "inactive";
  switch (r.review_state) {
    case "archived":
      return "archived";
    case "legal_review":
      return "legal_review";
    case "advisory":
      return "advisory";
    case "active":
      if (r.pack && SYSTEM_PACKS.has(r.pack)) return "system";
      return r.legal_status === "legally_reviewed" ? "applied" : "applied_illustrative";
    default:
      // draft, and any unknown state: never in force.
      return "draft";
  }
}

export const isEvaluated = (s: EffectiveStatus) => s === "advisory" || s === "system" || s === "applied" || s === "applied_illustrative";
