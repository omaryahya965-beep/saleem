// Item 15: useOrgPicker never reports a guessed organisation. While the personal workspace is still loading, a
// personal user must not see orgId = the first organisation (pages wrote into it); `ready` gates writes.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const deferred = <T,>() => {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
};
let orgs = deferred<unknown[]>();
let mine = deferred<unknown[]>();
let personal = deferred<unknown>();
vi.mock("@/lib/api/auth", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/lib/api/features", () => ({
  fetchMyOrgs: () => orgs.promise,
  fetchMyMemberships: () => mine.promise,
}));
vi.mock("@/lib/api/personal", () => ({ fetchPersonalWorkspace: () => personal.promise }));
const { useOrgPicker, setActiveOrg, PERSONAL } = await import("@/features/libraries/orgPicker");

const ORG = { id: "o1", org_members: [{ user_id: "u1", role: "owner" }] };
function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

describe("useOrgPicker ready (item 15)", () => {
  beforeEach(() => {
    orgs = deferred();
    mine = deferred();
    personal = deferred();
  });

  it("a personal user: orgs arrive first, personal still loading → no guessed org; then personal", async () => {
    setActiveOrg(PERSONAL);
    const { result } = renderHook(() => useOrgPicker(), { wrapper });
    await act(async () => {
      orgs.resolve([ORG]);
      mine.resolve([]);
    });
    await waitFor(() => expect(result.current.orgs.isSuccess).toBe(true));
    expect(result.current.ready).toBe(false);
    expect(result.current.orgId).toBe(""); // previously "o1": the race
    expect(result.current.role).toBeNull();
    await act(async () => personal.resolve({ id: "pw", display_name: null }));
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.orgId).toBe("");
    expect(result.current.mode).toBe("personal");
  });

  it("an organisation user: orgId only once everything resolved, then the stored org", async () => {
    setActiveOrg("o1");
    const { result } = renderHook(() => useOrgPicker(), { wrapper });
    await act(async () => {
      orgs.resolve([ORG]);
      personal.resolve(null);
    });
    expect(result.current.ready).toBe(false);
    expect(result.current.orgId).toBe("");
    await act(async () => mine.resolve([]));
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.orgId).toBe("o1");
    expect(result.current.mode).toBe("organization");
    expect(result.current.role).toBe("owner");
  });
});
