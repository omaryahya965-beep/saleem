// QA-PERF: the browser cache kept over a refresh (lib/cachePersist.ts), the central "work changed" invalidation
// (lib/api/workState.ts) and the remembered role hint (features/libraries/workspace.ts).
import { QueryClient, type QueryKey } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const KEY = "saleem.cache";
type Persist = typeof import("@/lib/cachePersist");

/** A page load: a new module instance and an empty memory cache; sessionStorage survives, as in a browser. */
async function pageLoad(): Promise<{ p: Persist; qc: QueryClient }> {
  vi.resetModules();
  unload();
  const add = vi.spyOn(window, "addEventListener");
  const p = await import("@/lib/cachePersist");
  const qc = new QueryClient();
  p.persistCacheOf(qc);
  const own = add.mock.calls.filter(([type]) => type === "pagehide");
  add.mockRestore();
  unload = () => own.forEach(([type, f]) => window.removeEventListener(type, f));
  return { p, qc };
}
/** jsdom keeps one window: the page that is gone must stop listening to it. */
let unload = () => {};
const leave = () => window.dispatchEvent(new Event("pagehide"));

describe("cache kept over a refresh", () => {
  beforeEach(() => sessionStorage.clear());

  it("shows the same user's lists at once after a refresh, and always asks the server again", async () => {
    const a = await pageLoad();
    a.p.restoreCacheFor("user-a");
    a.qc.setQueryData(["orgs"], [{ id: "o1" }]);
    a.qc.setQueryData(["personal", "cards"], new Map([["v1", { risk: 40 }]]));
    leave();
    const b = await pageLoad();
    expect(b.qc.getQueryData(["orgs"])).toBeUndefined(); // nothing before the session is confirmed
    b.p.restoreCacheFor("user-a");
    expect(b.qc.getQueryData(["orgs"])).toEqual([{ id: "o1" }]);
    const cards = b.qc.getQueryData<Map<string, unknown>>(["personal", "cards"]);
    expect(cards?.get("v1")).toEqual({ risk: 40 });
    expect(b.qc.getQueryState(["orgs"])?.isInvalidated).toBe(true);
  });

  it("never gives one user's data to another, and deletes it", async () => {
    const a = await pageLoad();
    a.p.restoreCacheFor("user-a");
    a.qc.setQueryData(["orgs"], [{ id: "secret" }]);
    leave();
    expect(sessionStorage.getItem(KEY)).toContain("secret");
    const b = await pageLoad();
    b.p.restoreCacheFor("user-b");
    expect(b.qc.getQueryData(["orgs"])).toBeUndefined();
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });

  it("a switch without a sign-out: the previous user's memory is never saved under the new user", async () => {
    const { p, qc } = await pageLoad();
    p.restoreCacheFor("user-a");
    qc.setQueryData(["orgs"], [{ id: "secret" }]);
    p.restoreCacheFor("user-b"); // the session changed; the shell has not cleared the memory yet
    leave();
    expect(sessionStorage.getItem(KEY) ?? "").not.toContain("secret");
    qc.clear();
    p.dropPersistedCache(); // what AppQueryClient.clear() does
    qc.setQueryData(["orgs"], [{ id: "mine" }]);
    leave();
    const stored = sessionStorage.getItem(KEY) ?? "";
    expect(stored).toContain('"user":"user-b"');
    expect(stored).toContain("mine");
  });

  it("nothing is left, or written later, after a sign-out", async () => {
    const { p, qc } = await pageLoad();
    p.restoreCacheFor("user-a");
    qc.setQueryData(["orgs"], [{ id: "o1" }]);
    leave();
    p.dropPersistedCache();
    expect(sessionStorage.getItem(KEY)).toBeNull();
    leave();
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });

  it("stores only listed queries: no reports, comments, invoices or search results", async () => {
    const { p, qc } = await pageLoad();
    p.restoreCacheFor("user-a");
    const never: QueryKey[] = [
      ["report", "v1"],
      ["review-queue"], // quotes the findings
      ["comments", "p1"],
      ["notifications"],
      ["billing", "o1", "history"],
      ["promotions", { search: "x" }],
    ];
    never.forEach((k) => qc.setQueryData(k, "PRIVATE"));
    qc.setQueryData(["promotions", {}], "LIST");
    qc.setQueryData(["billing", "o1", "subscription"], "PLAN");
    leave();
    const stored = sessionStorage.getItem(KEY) ?? "";
    expect(stored).not.toContain("PRIVATE");
    expect(stored).toContain("LIST");
    expect(stored).toContain("PLAN");
  });

  it("ignores an entry older than 30 minutes, of another build, or damaged", async () => {
    const spoil = [
      (s: Record<string, unknown>) => JSON.stringify({ ...s, at: Date.now() - 31 * 60_000 }),
      (s: Record<string, unknown>) => JSON.stringify({ ...s, build: "older.js" }),
      () => "{broken",
    ];
    for (const f of spoil) {
      const a = await pageLoad();
      a.p.restoreCacheFor("user-a");
      a.qc.setQueryData(["orgs"], [{ id: "o1" }]);
      leave();
      sessionStorage.setItem(KEY, f(JSON.parse(sessionStorage.getItem(KEY)!)));
      const b = await pageLoad();
      b.p.restoreCacheFor("user-a");
      expect(b.qc.getQueryData(["orgs"])).toBeUndefined();
      expect(sessionStorage.getItem(KEY)).toBeNull();
    }
  });
});

describe("work changed", () => {
  it("any successful mutation of the app marks lists, counters and dashboards stale, a failed one does not", async () => {
    const { getRouter } = await import("@/router");
    const qc = getRouter().options.context.queryClient;
    const work: QueryKey[] = [
      ["promotions", {}],
      ["personal", "promotions"],
      ["review-queue"],
      ["queue-badge", "o1", "reviewer"],
      ["role-workload", "o1", "u1"],
      ["workspace-overview", "o1"],
    ];
    const other: QueryKey[] = [["rulebook"], ["orgs"], ["report", "v1"]];
    const stale = (k: QueryKey) => qc.getQueryState(k)?.isInvalidated;
    [...work, ...other].forEach((k) => qc.setQueryData(k, 1));
    const run = (mutationFn: () => Promise<unknown>) =>
      qc.getMutationCache().build(qc, { mutationFn, retry: false }).execute(undefined);
    await run(() => Promise.reject(new Error("refused"))).catch(() => {});
    expect(work.map(stale)).toEqual(work.map(() => false));
    await run(() => Promise.resolve("decided"));
    expect(work.map(stale)).toEqual(work.map(() => true));
    expect(other.map(stale)).toEqual(other.map(() => false));
  }, 30_000); // loads the whole app once
});

describe("remembered role", () => {
  it("counts only for the workspace it was remembered for", async () => {
    vi.resetModules();
    localStorage.clear();
    const w = await import("@/features/libraries/workspace");
    w.setActiveOrg("o1");
    w.rememberRole("o1", "owner");
    expect(w.roleHint()).toBe("owner");
    w.setActiveOrg("o2");
    expect(w.roleHint()).toBeNull();
  });
});
