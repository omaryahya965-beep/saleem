// Rule lookups for deep links that the active rulebook cannot answer by itself (RLS: published and archived rulebook
// versions are public; drafts are not). Read-only.
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { isCompanyRuleCode, normalizeRuleCode, normalizeVersionId } from "@/lib/rules/links";
import type { RuleRowLike } from "./enrich";

export interface RuleVersionRow extends RuleRowLike {
  rulebook_version_id: string;
}
export interface VersionInfo {
  id: string;
  version_label: string;
  status: string;
  is_active: boolean;
}

/**
 * The rule as a given rulebook version holds it (a historic report's `?v=`), or, without a version, its most recent
 * row in any public version (an archived/removed rule). Never queried for company (INT-*) codes.
 */
export function useRuleLookup(
  code: string | undefined,
  version: string | undefined,
  enabled: boolean,
) {
  const c = normalizeRuleCode(code);
  const v = normalizeVersionId(version);
  return useQuery({
    queryKey: ["rb-rule-lookup", c, v ?? null],
    enabled: enabled && Boolean(c) && !isCompanyRuleCode(c),
    staleTime: 10 * 60_000,
    queryFn: async (): Promise<{ rule: RuleVersionRow | null; version: VersionInfo | null }> => {
      let q = supabase.from("rules").select("*").eq("code", c!);
      if (v) q = q.eq("rulebook_version_id", v);
      const { data: rows, error } = await q.limit(20);
      if (error) throw error;
      const list = (rows ?? []) as unknown as RuleVersionRow[];
      if (!list.length) return { rule: null, version: null };
      const ids = [...new Set(list.map((r) => r.rulebook_version_id))];
      const { data: versions, error: vErr } = await supabase
        .from("rulebook_versions")
        .select("id, version_label, status, is_active, published_at")
        .in("id", ids);
      if (vErr) throw vErr;
      const vs = (versions ?? []) as (VersionInfo & { published_at: string | null })[];
      // newest published version first
      vs.sort((a, b) => (b.published_at ?? "").localeCompare(a.published_at ?? ""));
      const pick = vs[0] ?? null;
      const rule = (pick && list.find((r) => r.rulebook_version_id === pick.id)) || list[0]!;
      return {
        rule,
        version: pick
          ? {
              id: pick.id,
              version_label: pick.version_label,
              status: pick.status,
              is_active: pick.is_active,
            }
          : null,
      };
    },
  });
}
