import {
  keepPreviousData,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { useMemo } from "react";
import { supabase } from "@/lib/supabase";
import {
  TERMINAL,
  fetchReport,
  fetchProfile,
  fetchRulebook,
  fetchSubmission,
  fetchSubmissions,
  signMedia,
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
export const REFERENCE_STALE = 10 * 60_000;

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
/** How often a check is asked about: a running one every second, one just sent every 1.5 s, one nobody started every 10 s. */
export const followEvery = (
  s: {
    status: string;
    heartbeat_at: string | null;
    attempts: number;
    created_at: string;
    progress?: number;
  },
  now = Date.now(),
): number => {
  if (
    s.status === "queued" &&
    !s.heartbeat_at &&
    !s.attempts &&
    now - new Date(s.created_at).getTime() > 60_000
  )
    return 10_000;
  // The report is being written: it is a moment away, so ask sooner than during the long stages.
  if (s.status === "analyzing") return (s.progress ?? 0) >= 95 ? 500 : 1_000;
  return 1_500;
};

export function useSubmissionStatus(id: string) {
  return useQuery({
    queryKey: qk.submission(id),
    queryFn: () => fetchSubmission(id),
    enabled: Boolean(id),
    // Stops when the pipeline is finished, and when there is nothing to follow: a check that does not exist or belongs
    // to somebody else used to be asked for again every 1.5 s for as long as the page stayed open.
    refetchInterval: (q) =>
      q.state.data
        ? TERMINAL.has(q.state.data.status)
          ? false
          : followEvery(q.state.data)
        : q.state.error
          ? false
          : 1500,
  });
}

/** Fetches the reference data of every report ahead of time (same cache entries as fetchReportCached). */
export function warmReportReferences(qc: QueryClient) {
  void qc.prefetchQuery({
    queryKey: qk.rulebook,
    queryFn: fetchRulebook,
    staleTime: REFERENCE_STALE,
  });
  void qc.prefetchQuery({
    queryKey: ["sources"],
    queryFn: fetchSources,
    staleTime: REFERENCE_STALE,
  });
}

/** A report whose reference data comes from the cache (used by the page and by lib/api/warm.ts). */
export const fetchReportCached = (qc: QueryClient, id: string) =>
  // PERF: the rulebook and sources come from the same cache entries the rulebook screens use (fresh for 10 min,
  // per signed-in user: the cache is cleared when the user changes) instead of ~1 MB downloaded per report.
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
    // Joins the status poll's request when one is in flight for this row, or takes the row it has just brought (the
    // compliance log asks for the report the moment the poll says «done»); anything older is read again.
    submission: qc.fetchQuery({
      queryKey: qk.submission(id),
      queryFn: () => fetchSubmission(id),
      staleTime: 1_000,
    }),
  });

/**
 * A version's report. QA-PERF: the findings do not wait for the signed addresses of an uploaded clip and its frames, and
 * those stay the same while the report refreshes (each answer to a finding refreshes it): a new address made the player
 * load the clip again from the start.
 */
export function useReport(id: string, enabled = true) {
  const qc = useQueryClient();
  const report = useQuery({
    queryKey: qk.report(id),
    queryFn: () => fetchReportCached(qc, id),
    enabled,
    staleTime: 60_000,
  });
  const bundle = report.data;
  const unsigned = bundle?.unsigned ?? null;
  const media = useQuery({
    queryKey: ["report-media", id, unsigned],
    queryFn: () => signMedia(unsigned!),
    enabled: Boolean(unsigned),
    // The addresses work for an hour: one taken from the cache is good for at least another 40 minutes.
    staleTime: 20 * 60_000,
    gcTime: 20 * 60_000,
  });
  const { data: signed, isPending } = media;
  const data = useMemo(
    () =>
      bundle && unsigned
        ? {
            ...bundle,
            mediaUrl: signed?.mediaUrl ?? bundle.mediaUrl,
            frameUrls: new Map([...bundle.frameUrls, ...(signed?.frameUrls ?? [])]),
            mediaPending: isPending,
          }
        : bundle,
    [bundle, unsigned, signed, isPending],
  );
  return { ...report, data } as typeof report;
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
