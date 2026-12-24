// QA-PERF: the one place that knows which cached queries show the state of work (lists, counters, dashboards). The
// dashboard counters, the sidebar badge and the ads list were never refreshed after a decision, a submission or an
// upload: they stayed up to 30–60 s behind. Every successful mutation and every new notification (= another user or the
// pipeline did something) now marks them stale: what is on screen refetches, the rest refetches when it is opened. A mutation's
// own onSuccess must not refresh these keys again: the first answer would be thrown away and asked for twice.
import type { QueryClient } from "@tanstack/react-query";

export const WORK_STATE_KEYS: readonly string[] = [
  "promotions",
  "personal",
  "submissions",
  "review-queue",
  "queue-badge",
  "role-workload",
  "workspace-overview",
  "org-metrics",
  "summary-promotions",
  "summary-queue",
];

export function invalidateWorkState(qc: Pick<QueryClient, "invalidateQueries">): void {
  void qc.invalidateQueries({
    predicate: (q) => WORK_STATE_KEYS.includes(String(q.queryKey[0])),
  });
}
