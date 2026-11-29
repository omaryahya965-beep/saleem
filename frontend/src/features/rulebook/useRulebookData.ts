// One data layer for the three rulebooks (public, individual, organisation): the active version's rules, their
// packs and sources from the database, each rule with its C3 effective status, and the coverage computed from the
// same rows. Presentation and actions differ by context; the data and its interpretation never do.
import { useMemo } from "react";
import { useRulebook } from "@/lib/api/hooks";
import { usePacks, useSources } from "@/lib/api/rules";
import { computeCoverage, coverageTotals } from "@/lib/rules/coverage";
import {
  AUTHORITY_ORDER,
  toRuleViews,
  type PackRow,
  type RuleRowLike,
  type SourceRow,
} from "./enrich";

export function useRulebookData() {
  const book = useRulebook();
  const packs = usePacks();
  const sources = useSources();

  const rules = useMemo(
    () =>
      book.data && packs.data && sources.data
        ? toRuleViews(
            book.data.rules as unknown as RuleRowLike[],
            packs.data as unknown as PackRow[],
            sources.data as unknown as SourceRow[],
          )
        : [],
    [book.data, packs.data, sources.data],
  );
  const coverage = useMemo(() => computeCoverage(rules, AUTHORITY_ORDER), [rules]);
  const totals = useMemo(() => coverageTotals(coverage), [coverage]);

  const isError = book.isError || packs.isError || sources.isError;
  const isPending = !isError && (book.isPending || packs.isPending || sources.isPending);
  return {
    rules,
    /** The raw rows (for the platform-admin review-state action). */
    rows: book.data?.rules ?? [],
    packs: packs.data ?? [],
    /** Regulatory sources (for rule rows looked up outside the active version). */
    sources: (sources.data ?? []) as unknown as SourceRow[],
    version: book.data?.version ?? null,
    coverage,
    totals,
    isPending,
    isError,
    isEmpty: !isPending && !isError && rules.length === 0,
    error: book.error ?? packs.error ?? sources.error,
    refetch: () => {
      void book.refetch();
      void packs.refetch();
      void sources.refetch();
    },
  };
}

export type RulebookData = ReturnType<typeof useRulebookData>;
