import { useQuery } from "@tanstack/react-query";
import { useEffect, useSyncExternalStore } from "react";
import { useAuth } from "@/lib/api/auth";
import {
  activeWorkspace,
  PERSONAL,
  rememberRole,
  resolveWorkspace,
  setActiveOrg,
  subscribeWorkspace,
} from "./workspace";

// The active workspace is shared by the sidebar, the account menu's switcher and every page's org picker, and
// remembered per browser (a convenience only: membership, ownership and permissions are always checked by the server).
// It is an organisation id, or PERSONAL for the user's personal workspace (D211). See ./workspace.ts.
export { PERSONAL, setActiveOrg };

// Lazily: the page frame also runs on public pages, which must not wait for the Supabase client and the data layer.
const fetchMyOrgs = async () => (await import("@/lib/api/features")).fetchMyOrgs();
const fetchMyMemberships = async () => (await import("@/lib/api/features")).fetchMyMemberships();
const fetchPersonalWorkspace = async () =>
  (await import("@/lib/api/personal")).fetchPersonalWorkspace();

/**
 * The user's workspaces and the active one: an organisation (stored, else the first) with the user's role in it, or
 * the personal workspace (chosen explicitly, or the only workspace of a user without an organisation).
 * `mode` is "personal" whenever no organisation is active; `personal.data` is null until the user chose personal use.
 */
export function useOrgPicker() {
  const { user } = useAuth();
  const orgs = useQuery({ queryKey: ["orgs"], queryFn: fetchMyOrgs, enabled: Boolean(user) });
  // Own memberships: external partners/reviewers can read their own row but not the organisation.
  const mine = useQuery({
    queryKey: ["my-memberships", user?.id],
    queryFn: fetchMyMemberships,
    enabled: Boolean(user),
  });
  const personal = useQuery({
    queryKey: ["personal-workspace", user?.id],
    queryFn: fetchPersonalWorkspace,
    enabled: Boolean(user),
  });
  const stored = useSyncExternalStore(subscribeWorkspace, activeWorkspace);
  // Item 15: until all three queries SUCCEEDED the active workspace is unknown: never a guessed first organisation
  // (for a personal user whose personal workspace was still loading, pages wrote into it). Writes wait for `ready`.
  const ready = orgs.isSuccess && mine.isSuccess && personal.isSuccess;
  const { orgId, role } = ready
    ? resolveWorkspace({
        orgs: orgs.data,
        mine: mine.data,
        hasPersonal: Boolean(personal.data),
        stored,
        userId: user?.id,
      })
    : { orgId: "", role: null };
  useEffect(() => rememberRole(orgId, role), [orgId, role]);
  const mode: "personal" | "organization" = orgId ? "organization" : "personal";
  return {
    orgs,
    mine,
    personal,
    orgId,
    setOrgId: setActiveOrg,
    role,
    mode,
    ready,
    userId: user?.id ?? null,
  };
}

export type OrgPicker = ReturnType<typeof useOrgPicker>;
