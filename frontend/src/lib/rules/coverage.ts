// Rulebook coverage computed from the same rule rows the page shows, with the C3 status (lib/rules/status.ts), so the
// numbers match what the engine evaluates. It mirrors `public.rulebook_coverage()` (C3) without depending on it.
import { coverageBucket, type EffectiveStatus } from "./status";

export interface CoverageInput {
  authority: string;
  status: EffectiveStatus;
}

export interface CoverageRow {
  authority: string;
  /** Applied (legally reviewed + illustrative). */
  applied: number;
  /** Of `applied`, those still illustrative (pending legal review). */
  illustrative: number;
  advisory: number;
  /** Draft or in legal review: listed, never evaluated. */
  notApplied: number;
  total: number;
}

/** Authorities that are not regulators (SALEEM's own checks, unmapped rules) are left out. */
const NOT_A_REGULATOR = new Set(["INTERNAL", "OTHER"]);

export function computeCoverage(
  rules: CoverageInput[],
  order: readonly string[] = [],
): CoverageRow[] {
  const rows = new Map<string, CoverageRow>();
  for (const r of rules) {
    if (NOT_A_REGULATOR.has(r.authority)) continue;
    const bucket = coverageBucket(r.status);
    if (bucket === "excluded") continue;
    const row = rows.get(r.authority) ?? {
      authority: r.authority,
      applied: 0,
      illustrative: 0,
      advisory: 0,
      notApplied: 0,
      total: 0,
    };
    row[bucket] += 1;
    if (r.status === "applied_illustrative") row.illustrative += 1;
    row.total += 1;
    rows.set(r.authority, row);
  }
  const rank = (a: string) => {
    const i = order.indexOf(a);
    return i === -1 ? order.length : i;
  };
  return [...rows.values()].sort(
    (a, b) =>
      // Most applied first, then the reference order, so the table leads with what SALEEM actually checks.
      b.applied + b.advisory - (a.applied + a.advisory) || rank(a.authority) - rank(b.authority),
  );
}

export function coverageTotals(rows: CoverageRow[]): Omit<CoverageRow, "authority"> {
  return rows.reduce(
    (t, r) => ({
      applied: t.applied + r.applied,
      illustrative: t.illustrative + r.illustrative,
      advisory: t.advisory + r.advisory,
      notApplied: t.notApplied + r.notApplied,
      total: t.total + r.total,
    }),
    { applied: 0, illustrative: 0, advisory: 0, notApplied: 0, total: 0 },
  );
}
