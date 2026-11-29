import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import {
  TERMINAL,
  fetchReport,
  fetchProfile,
  fetchRulebook,
  fetchSubmission,
  fetchSubmissions,
  type SubmissionListParams,
} from "./data";
import { fetchSources } from "./rules";

export const qk = {
  rulebook: ["rulebook"] as const,
  submissions: (p: SubmissionListParams) => ["submissions", p] as const,
  submission: (id: string) => ["submission", id] as const,
  report: (id: string) => ["report", id] as const,
};

/** Reference data (rulebook, sources) stays fresh for 10 minutes. */
const REFERENCE_STALE = 10 * 60_000;

export function useRulebook() {
  return useQuery({ queryKey: qk.rulebook, queryFn: fetchRulebook, staleTime: REFERENCE_STALE });
}

export function useSubmissions(p: SubmissionListParams, enabled = true) {
  return useQuery({
    queryKey: qk.submissions(p),
    queryFn: () => fetchSubmissions(p),
    enabled,
    placeholderData: keepPreviousData,
    // Keep processing rows fresh without manual reloads.
    refetchInterval: (q) =>
      q.state.data?.items.some((s) => !TERMINAL.has(s.status)) ? 4000 : false,
  });
}

/** Polls the submission while the pipeline runs (real progress from the backend). */
export function useSubmissionStatus(id: string) {
  return useQuery({
    queryKey: qk.submission(id),
    queryFn: () => fetchSubmission(id),
    enabled: Boolean(id),
    refetchInterval: (q) => (q.state.data && TERMINAL.has(q.state.data.status) ? false : 1500),
  });
}

export function useReport(id: string, enabled = true) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: qk.report(id),
    // PERF: the rulebook and sources come from the same cache entries the rulebook screens use (fresh for 10 min,
    // per signed-in user: the cache is cleared when the user changes) instead of ~1 MB downloaded per report.
    queryFn: () =>
      fetchReport(id, {
        rulebook: qc.fetchQuery({
          queryKey: qk.rulebook,
          queryFn: fetchRulebook,
          staleTime: REFERENCE_STALE,
        }),
        sources: qc.fetchQuery({
          queryKey: ["sources"],
          queryFn: fetchSources,
          staleTime: REFERENCE_STALE,
        }),
        // Always fresh (staleTime 0), but joins the status poll's request when one is in flight for this row.
        submission: qc.fetchQuery({
          queryKey: qk.submission(id),
          queryFn: () => fetchSubmission(id),
          staleTime: 0,
        }),
      }),
    enabled,
    staleTime: 60_000,
  });
}

export function useProfile(userId: string | undefined) {
  return useQuery({
    queryKey: ["profile", userId],
    queryFn: () => fetchProfile(userId!),
    enabled: Boolean(userId),
  });
}

export { useIsAdmin } from "./roles";

export function useEvalRuns() {
  return useQuery({
    queryKey: ["eval-runs"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("eval_runs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(10);
      if (error) throw error;
      return data ?? [];
    },
  });
}
