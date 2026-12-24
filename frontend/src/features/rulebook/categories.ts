// Practical categories and the simple filters of the Rules page. Pure functions (tested in rulebook-explorer.test.ts):
// the page shows what an ordinary user looks for ("I advertise food", "I'm a creator"), not the database's packs.
// Categories group the rulebook sectors (enrich.ts PACK_SECTOR); filters only browse, they never change an analysis.
import { isEvaluated, type EffectiveStatus } from "@/lib/rules/status";
import { searchText, type RuleView } from "./enrich";

export const CATEGORIES = [
  { id: "creators", sectors: ["MEDIA"] },
  { id: "ai", sectors: ["AI"] },
  { id: "commerce", sectors: ["GEN", "SALE", "COMP"] },
  { id: "data", sectors: ["PD"] },
  { id: "finance", sectors: ["BANK", "CMA", "INS"] },
  { id: "realestate", sectors: ["RE"] },
  { id: "health", sectors: ["FOOD", "DRUG", "DEV", "COS"] },
  { id: "travel", sectors: ["TR", "HOT", "HAJ"] },
  { id: "saleem", sectors: ["SYS"] },
  { id: "other", sectors: ["OTHER"] },
] as const;
export type CategoryId = (typeof CATEGORIES)[number]["id"];

const SECTOR_CATEGORY = new Map<string, CategoryId>(
  CATEGORIES.flatMap((c) => c.sectors.map((s) => [s, c.id] as [string, CategoryId])),
);
export const categoryOf = (r: Pick<RuleView, "sector">): CategoryId =>
  SECTOR_CATEGORY.get(r.sector) ?? "other";

/**
 * Four plain status groups instead of eight lifecycle states:
 * checked (applied, illustrative, SALEEM checks) · advisory (capped warnings) · reference (draft, in legal review:
 * listed, not checked) · archived (archived or inactive; hidden unless asked for).
 */
export type StatusGroup = "checked" | "advisory" | "reference" | "archived";
export function statusGroup(s: EffectiveStatus): StatusGroup {
  if (s === "archived" || s === "inactive") return "archived";
  if (s === "advisory") return "advisory";
  return isEvaluated(s) ? "checked" : "reference";
}

export interface ExplorerFilter {
  q: string;
  /** a category id, "sector" (the organisation's authorities) or "all" */
  cat: string;
  /** an authority code or "all" */
  auth: string;
  /** a status group or "all" (all except archived) */
  status: "all" | StatusGroup;
}
export const EMPTY_FILTER: ExplorerFilter = { q: "", cat: "all", auth: "all", status: "all" };

/** Order inside the list: what is checked first, then advisory, then reference; by authority, then code. */
const GROUP_ORDER: Record<StatusGroup, number> = {
  checked: 0,
  advisory: 1,
  reference: 2,
  archived: 3,
};

// One comparer each: localeCompare() builds a new one for every pair.
const byText = new Intl.Collator();
const byCode = new Intl.Collator("en", { numeric: true });

export function filterRules(
  rules: RuleView[],
  f: ExplorerFilter,
  opts: { sectorAuthorities?: string[]; labels?: (r: RuleView) => string[] } = {},
): RuleView[] {
  const term = f.q.trim().toLowerCase();
  const out = rules.filter((r) => {
    const g = statusGroup(r.status);
    if (f.status === "all" ? g === "archived" && !term : g !== f.status) return false;
    if (f.cat === "sector") {
      if (!(opts.sectorAuthorities ?? []).includes(r.authority)) return false;
    } else if (f.cat !== "all" && categoryOf(r) !== f.cat) return false;
    if (f.auth !== "all" && r.authority !== f.auth) return false;
    if (term && !searchText(r, opts.labels?.(r) ?? []).includes(term)) return false;
    return true;
  });
  return out.sort(
    (a, b) =>
      GROUP_ORDER[statusGroup(a.status)] - GROUP_ORDER[statusGroup(b.status)] ||
      byText.compare(a.authority, b.authority) ||
      byCode.compare(a.code, b.code),
  );
}

/** Rules per category (archived excluded), for the chips. */
export function categoryCounts(rules: RuleView[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of rules) {
    if (statusGroup(r.status) === "archived") continue;
    const c = categoryOf(r);
    m.set(c, (m.get(c) ?? 0) + 1);
  }
  return m;
}

/** The previous and next rule around `code` in the list on screen (wraps at neither end). */
export function neighbours(list: RuleView[], code: string) {
  const i = list.findIndex((r) => r.code === code);
  return {
    index: i,
    prev: i > 0 ? list[i - 1]! : null,
    next: i >= 0 && i < list.length - 1 ? list[i + 1]! : null,
  };
}

/** Source verification state → tone for its label (verification is never a legal approval). */
export function sourceCheckTone(state: string | null | undefined): "green" | "neutral" | "amber" {
  if (state === "direct_article_verified" || state === "official_source_verified") return "green";
  if (state === "internal_system_check" || !state || state === "not_verified") return "neutral";
  return "amber";
}

/** Creator quick picks (individual rulebook): the requirements most creators ask about, if they are in the data. */
export const CREATOR_PICKS = ["MAW-01", "MAW-04", "AI-01", "COM-01"] as const;
