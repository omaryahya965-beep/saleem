// The advertisements an organisation home sorts into the role's agenda (features/org/roleAgenda.ts).
import { supabase } from "@/lib/supabase";
import { allRows } from "./allRows";
import type { AgendaRow } from "@/features/org/roleAgenda";

export const workloadKey = (orgId: string, userId: string | undefined) =>
  ["role-workload", orgId, userId] as const;

export async function fetchWorkload(orgId: string): Promise<AgendaRow[]> {
  const rows = await allRows<AgendaRow>((from, to) =>
    supabase
      .from("promotions")
      .select(
        "id, title, review_status, assigned_reviewer_id, owner_id, escalated_to, deadline_at, submitted_at, first_decision_at, updated_at",
      )
      .eq("org_id", orgId)
      .order("id")
      .range(from, to),
  );
  return rows.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}

/** Roles whose home shows the organisation's pipeline; the server refuses `workspace_overview` to the others. */
export const OVERVIEW_ROLES: readonly string[] = ["owner", "admin", "compliance_lead", "viewer"];

export async function fetchWorkspaceOverview<T>(orgId: string): Promise<T> {
  const { data, error } = await (
    supabase.rpc.bind(supabase) as unknown as (
      f: string,
      a: object,
    ) => PromiseLike<{ data: unknown; error: { message: string } | null }>
  )("workspace_overview", { _org: orgId });
  if (error) throw new Error(error.message);
  return data as T;
}
