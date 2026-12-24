// QA round 2: reading past the server's 1,000-row answer, the demo role's workspace note, which pages carry the app's
// frame, the answers kept in a prerendered page, and the personal cards made from the list itself.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const createSignedUrls = vi.hoisted(() => vi.fn());
const invoke = vi.hoisted(() => vi.fn());
const verifyOtp = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase", () => ({
  supabase: {
    rpc: vi.fn(),
    functions: { invoke },
    auth: { verifyOtp },
    storage: { from: () => ({ createSignedUrls }) },
  },
}));
import { hasPublicFrame } from "@/components/layout/siteFrame";
import * as workspace from "@/features/libraries/workspace";
import { allRows } from "@/lib/api/allRows";
import { signInAsPersona } from "@/lib/api/auth";
import { useVersionCards } from "@/lib/api/personal";
import type { PromotionListItem } from "@/lib/api/promotions";

describe("allRows", () => {
  const server = (total: number) =>
    vi.fn((from: number, to: number) =>
      Promise.resolve({
        data: Array.from({ length: Math.max(0, Math.min(total, to + 1) - from) }, (_, i) => ({
          id: from + i,
        })),
        error: null,
      }),
    );

  it("asks once when everything fits in one answer", async () => {
    const page = server(999);
    expect(await allRows(page)).toHaveLength(999);
    expect(page).toHaveBeenCalledTimes(1);
  });

  it("reads every page of a larger organisation, in order", async () => {
    for (const total of [1000, 1001, 5000, 6500]) {
      const rows = await allRows(server(total));
      expect(rows.map((r) => r.id)).toEqual(Array.from({ length: total }, (_, i) => i));
    }
  });

  it("counts a row once when it moves to a later page meanwhile", async () => {
    const page = (from: number) =>
      Promise.resolve({
        data: from
          ? [{ id: 999 }, { id: 1000 }]
          : Array.from({ length: 1000 }, (_, id) => ({ id })),
        error: null,
      });
    const rows = await allRows((from) => (from <= 1000 ? page(from) : page(1)));
    expect(rows).toHaveLength(1001);
  });

  it("fails as a whole, with the server's code: a partial list never passes for a complete one", async () => {
    const page = (from: number) =>
      Promise.resolve(
        from
          ? { data: null, error: { message: "permission denied", code: "42501" } }
          : { data: Array.from({ length: 1000 }, (_, id) => ({ id })), error: null },
      );
    await expect(allRows(page)).rejects.toMatchObject({ sqlCode: "42501" });
  });
});

describe("demo role's workspace", () => {
  beforeEach(() => {
    localStorage.clear();
    invoke.mockResolvedValue({ data: { token_hash: "t" }, error: null });
  });
  const signIn = (app_metadata: object) => {
    verifyOtp.mockResolvedValue({ data: { user: { app_metadata } }, error: null });
    return signInAsPersona("owner");
  };

  it("is taken from the account's note, and ignored when incomplete", async () => {
    const home = { org: "o1", role: "owner" };
    await expect(signIn({ demo_home: home })).resolves.toEqual(home);
    await expect(signIn({ demo_home: { org: "o1" } })).resolves.toBeUndefined();
    await expect(signIn({})).resolves.toBeUndefined();
  });

  it("never outlives the previous role, and never applies to the individual demo", () => {
    workspace.enterDemoWorkspace(false, { org: "o1", role: "owner" });
    expect([workspace.activeWorkspace(), workspace.roleHint()]).toEqual(["o1", "owner"]);
    workspace.enterDemoWorkspace(false);
    expect([workspace.activeWorkspace(), workspace.roleHint()]).toEqual(["", null]);
    workspace.enterDemoWorkspace(true, { org: "o1", role: "owner" });
    expect([workspace.activeWorkspace(), workspace.roleHint()]).toEqual([workspace.PERSONAL, null]);
  });

  it("a wrong note changes nothing once the memberships are known", () => {
    const org = (id: string) => ({ id, org_members: [{ user_id: "u", role: "viewer" }] });
    const p = { orgs: [org("mine")], mine: [], hasPersonal: false, userId: "u" };
    expect(workspace.resolveWorkspace({ ...p, stored: "someone-elses" })).toEqual({
      orgId: "mine",
      role: "viewer",
    });
  });
});

describe("page frame", () => {
  it("marketing pages keep the public frame; the rulebook and sign-in pages only for visitors", () => {
    for (const p of ["/", "/pricing", "/individuals", "/business", "/sample", "/sample/x"])
      expect([hasPublicFrame(p, false), hasPublicFrame(p, true)]).toEqual([true, true]);
    for (const p of ["/rules", "/rules/COM-01", "/login", "/signup", "/reset-password"])
      expect([hasPublicFrame(p, false), hasPublicFrame(p, true)]).toEqual([true, false]);
    for (const p of ["/dashboard", "/promotions/1", "/legal/terms", "/checks/1", "/rulesets"])
      expect([hasPublicFrame(p, false), hasPublicFrame(p, true)]).toEqual([false, false]);
  });
});

describe("answers kept in the page", () => {
  afterEach(() => document.getElementById("prerender-data")?.remove());
  const load = async (text?: string) => {
    vi.resetModules();
    document.getElementById("prerender-data")?.remove();
    if (text !== undefined) {
      const el = document.createElement("script");
      el.type = "application/json";
      el.id = "prerender-data";
      el.textContent = text;
      document.body.append(el);
    }
    return (await import("@/lib/prerender")).builtData;
  };

  it("are read when present; a page without them, or a damaged one, simply asks the server", async () => {
    expect((await load('{"plan_catalog":[{"id":"free"}]}'))("plan_catalog")).toEqual([
      { id: "free" },
    ]);
    expect((await load('{"plan_catalog":[]}'))("authority_coverage")).toBeUndefined();
    expect((await load("{broken"))("plan_catalog")).toBeUndefined();
    expect((await load())("plan_catalog")).toBeUndefined();
  });
});

describe("personal cards", () => {
  const ad = (current: object | null) => ({ id: "p", title: "t", current }) as PromotionListItem;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
  );
  const run = {
    started_at: "2026-12-24",
    findings: [{ severity: "violation" }, { severity: "warning" }, { severity: "warning" }],
  };

  it("count the latest run's findings without asking the server again", () => {
    createSignedUrls.mockReset();
    const { result } = renderHook(
      () =>
        useVersionCards([
          ad({ id: "v1", kind: "text", analysis_runs: [run] }),
          ad({ id: "v2", kind: "text", analysis_runs: [] }),
          ad(null),
        ]),
      { wrapper },
    );
    expect(result.current.get("v1")).toMatchObject({
      violations: 1,
      warnings: 2,
      previewUrl: null,
    });
    // Never analysed is not «no findings».
    expect(result.current.get("v2")).toMatchObject({ violations: null, warnings: null });
    expect(result.current.size).toBe(2);
    expect(createSignedUrls).not.toHaveBeenCalled();
  });

  it("asks for a preview only for media that still exists", async () => {
    createSignedUrls
      .mockReset()
      .mockResolvedValue({ data: [{ path: "a.jpg", signedUrl: "https://x/a" }] });
    const rows = [
      ad({ id: "v1", kind: "video", thumbnail_path: "a.jpg" }),
      ad({ id: "v2", kind: "video", thumbnail_path: "b.jpg", media_deleted_at: "2026-12-01" }),
    ];
    const { result } = renderHook(() => useVersionCards(rows), { wrapper });
    await waitFor(() => expect(result.current.get("v1")?.previewUrl).toBe("https://x/a"));
    expect(result.current.get("v2")?.previewUrl).toBeNull();
    expect(createSignedUrls).toHaveBeenCalledWith(["a.jpg"], 3600);
  });
});
