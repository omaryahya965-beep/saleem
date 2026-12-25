// QA round 3: one regression test per confirmed problem that a unit test can show (the overdue rule: overdue.test.ts; the
// watchdog: pgTAP p28; visitors who share a demo role: scripts/qa-demo-isolation.mjs).
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  signOut: vi.fn((_?: unknown) => Promise.resolve({ error: null })),
  session: null as unknown,
  submission: vi.fn(),
  fetchReport: vi.fn(),
}));
vi.mock("@/lib/supabase", () => ({
  supabase: {
    rpc: vi.fn(),
    auth: {
      signOut: m.signOut,
      getSession: () => Promise.resolve({ data: { session: m.session } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    },
  },
}));
vi.mock("@/lib/api/data", async (original) => ({
  ...(await original<typeof import("@/lib/api/data")>()),
  fetchReport: m.fetchReport,
  fetchSubmission: m.submission,
  fetchRulebook: vi.fn(() => Promise.resolve({ version: null, rules: [] })),
}));
vi.mock("@/lib/api/rules", async (original) => ({
  ...(await original<typeof import("@/lib/api/rules")>()),
  fetchSources: vi.fn(() => Promise.resolve([])),
}));
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  Link: ({ children }: { children?: ReactNode }) => <a href="#x">{children}</a>,
  useNavigate: () => () => {},
}));
import { ApiErrorState } from "@/components/feedback/ApiErrorState";
import { EmptyState } from "@/components/ui";
import { PersonalAdPanel } from "@/features/personal/PersonalAdPanel";
import { analysisState } from "@/features/promotions/PromotionPage";
import { useNeverStarted } from "@/features/reports/useNeverStarted";
import { I18nProvider } from "@/i18n";
import { signOut } from "@/lib/api/auth";
import { followEvery, useReport, useSubmissionStatus } from "@/lib/api/hooks";
import type { Promotion, VersionSummary } from "@/lib/api/promotions";
import ar from "@/i18n/modules/me.ar.json";

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <I18nProvider>{children}</I18nProvider>
  </QueryClientProvider>
);

describe("signing out of a shared demo role", () => {
  beforeEach(() => m.signOut.mockClear());
  const user = (meta: object) => ({ user: { id: "u1", app_metadata: meta } });
  it("ends this browser's session only, not the other visitors'", async () => {
    m.session = user({ demo: true });
    await signOut();
    expect(m.signOut).toHaveBeenCalledExactlyOnceWith({ scope: "local" });
  });
  it("is unchanged for a real account", async () => {
    m.session = user({});
    await signOut();
    expect(m.signOut).toHaveBeenCalledExactlyOnceWith(undefined);
  });
});

describe("an advertisement nobody has checked", () => {
  const version = (p: Partial<VersionSummary> = {}) =>
    ({
      id: "v1",
      status: "queued",
      attempts: 0,
      heartbeat_at: null,
      created_at: new Date().toISOString(),
      ...p,
    }) as VersionSummary;
  afterEach(() => vi.useRealTimers());

  it("is «not started», and a check waiting its turn is not", () => {
    expect(analysisState("queued", false, true)).toBe("not_started");
    expect(analysisState("queued", false, false)).toBe("queued");
    expect(analysisState("transcribing", false, true)).toBe("transcribing");
  });
  it("counts as not started five seconds after it was saved, unless a worker took it", () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ v }) => useNeverStarted(v), {
      initialProps: { v: version() },
    });
    expect(result.current).toBe(false); // just saved: the start request is on its way
    act(() => void vi.advanceTimersByTime(5_100));
    expect(result.current).toBe(true);
    rerender({ v: version({ attempts: 1, heartbeat_at: new Date().toISOString() }) });
    expect(result.current).toBe(false);
  });
  it("never says «being checked now» in the individual's panel", () => {
    const panel = (notStarted: boolean) =>
      render(
        <PersonalAdPanel
          promotion={{ id: "p1", title: "x" } as Promotion}
          latest={version()}
          report={undefined}
          notStarted={notStarted}
        />,
        { wrapper },
      );
    const { unmount } = panel(true);
    expect(screen.getByRole("heading")).toHaveTextContent(ar.me.ad.leadUnchecked);
    unmount();
    panel(false);
    expect(screen.getByRole("heading")).toHaveTextContent(ar.me.ad.leadRunning);
  });
  it("is asked about every 10 s, a just sent check every 1.5 s, a running one every second", () => {
    const old = version({ created_at: "2026-11-01T00:00:00Z" });
    expect(followEvery(old)).toBe(10_000);
    expect(followEvery(version())).toBe(1_500);
    expect(followEvery({ ...old, attempts: 1 })).toBe(1_500);
    // Round 4: was 1.5 s. The finished report is noticed sooner; the last step is asked about twice a second.
    expect(followEvery({ ...old, status: "analyzing" })).toBe(1_000);
    expect(followEvery({ ...old, status: "analyzing", progress: 95 })).toBe(500);
  });
});

describe("the compliance log", () => {
  it("reads the version once: the report takes the row the status has just brought", async () => {
    m.submission.mockResolvedValue({ id: "v1", status: "done" });
    m.fetchReport.mockImplementation(
      async (_: string, shared: { submission: Promise<unknown> }) => ({
        submission: await shared.submission,
        frameUrls: new Map(),
        unsigned: null,
      }),
    );
    const { result } = renderHook(
      () => {
        const status = useSubmissionStatus("v1");
        return useReport("v1", status.data?.status === "done");
      },
      { wrapper },
    );
    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(m.submission).toHaveBeenCalledTimes(1);
  });
});

describe("a notice that is the whole page", () => {
  it("carries the page's main heading; inside a page it does not", () => {
    const { unmount } = render(<EmptyState page title="A" />, { wrapper });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("A");
    unmount();
    const second = render(<ApiErrorState page title="B" error={new Error("x")} />, { wrapper });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("B");
    second.unmount();
    render(<EmptyState title="C" />, { wrapper });
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("C");
  });
});
