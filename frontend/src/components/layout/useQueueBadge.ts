// The live count beside «المراجعات» in the business sidebar: what waits for you, by role. Counted by the server on the
// advertisements the caller can read (RLS), never estimated. Reviewers: open reviews assigned to them; legal: open
// referrals to them; managers: open reviews nobody is assigned to. Other roles have no queue badge.
import { useQuery } from "@tanstack/react-query";
import type { OrgRole } from "@/lib/permissions";

const OPEN = ["pending_review", "in_review", "escalated"] as const;

export function useQueueBadge(orgId: string | null, role: OrgRole | null, userId: string | null) {
  const kind =
    role === "reviewer"
      ? "reviewer"
      : role === "legal"
        ? "legal"
        : role === "owner" || role === "admin" || role === "compliance_lead"
          ? "manager"
          : null;
  return useQuery({
    queryKey: ["queue-badge", orgId, kind, userId],
    enabled: Boolean(orgId && userId && kind),
    staleTime: 60_000,
    queryFn: async () => {
      // Lazily: the page frame also runs on public pages, which must not wait for the Supabase client.
      const { supabase } = await import("@/lib/supabase");
      let q = supabase
        .from("promotions")
        .select("id", { count: "exact", head: true })
        .eq("org_id", orgId!);
      if (kind === "reviewer") q = q.eq("assigned_reviewer_id", userId!).in("review_status", OPEN);
      else if (kind === "legal") q = q.eq("escalated_to", userId!).eq("review_status", "escalated");
      else q = q.is("assigned_reviewer_id", null).in("review_status", OPEN);
      const { count, error } = await q;
      if (error) throw new Error(error.message);
      return count ?? 0;
    },
  });
}
