// The active workspace: which one is remembered by this browser, and which one it resolves to for a user.
import type { OrgRole } from "@/lib/permissions";

const KEY = "saleem.activeOrg";
export const PERSONAL = "personal";
const subs = new Set<() => void>();
let current = (() => {
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
})();
/** The remembered workspace: an organisation id, PERSONAL, or "" (never chosen). */
export const activeWorkspace = () => current;
/**
 * The user's role in the remembered organisation: only a hint for lib/api/warm.ts (which panels to start loading). It
 * shows, hides and permits nothing; screens use the role from the memberships and the server checks every read.
 */
const ROLE_KEY = "saleem.activeOrgRole";
let hint = "";
try {
  hint = localStorage.getItem(ROLE_KEY) ?? "";
} catch {
  /* storage unavailable */
}
export const roleHint = () =>
  hint.startsWith(`${current}:`) ? hint.slice(current.length + 1) : null;
export function rememberRole(orgId: string, role: string | null) {
  const next = `${orgId}:${role ?? ""}`;
  if (!orgId || next === hint) return;
  hint = next;
  try {
    localStorage.setItem(ROLE_KEY, next);
  } catch {
    /* storage unavailable: keep it in memory */
  }
}
export function setActiveOrg(id: string) {
  current = id;
  try {
    localStorage.setItem(KEY, id);
  } catch {
    /* storage unavailable: keep it in memory */
  }
  subs.forEach((f) => f());
}
/**
 * After a demo sign-in: the individual demo opens its personal workspace, an organisation role the sandbox
 * organisation. `home` (lib/api/auth.tsx DemoHome) names it before the memberships arrive; without it, they decide.
 */
export function enterDemoWorkspace(individual: boolean, home?: { org: string; role: string }) {
  setActiveOrg(individual ? PERSONAL : (home?.org ?? ""));
  if (home && !individual) rememberRole(home.org, home.role);
}
export const subscribeWorkspace = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};

/** The active workspace once the user's organisations, memberships and personal workspace are known. */
export function resolveWorkspace(p: {
  orgs: { id: string; org_members: { user_id: string; role: string }[] }[];
  mine: { org_id: string; role: string }[];
  hasPersonal: boolean;
  stored: string;
  userId: string | undefined;
}): { orgId: string; role: OrgRole | null } {
  const external = p.orgs.length === 0 ? p.mine[0] : undefined;
  const orgId =
    p.stored === PERSONAL && p.hasPersonal
      ? ""
      : p.orgs.some((o) => o.id === p.stored)
        ? p.stored
        : (p.orgs[0]?.id ?? external?.org_id ?? "");
  const role = orgId
    ? ((p.orgs.find((o) => o.id === orgId)?.org_members.find((m) => m.user_id === p.userId)
        ?.role as OrgRole | undefined) ??
      (external?.role as OrgRole | undefined) ??
      null)
    : null;
  return { orgId, role };
}
