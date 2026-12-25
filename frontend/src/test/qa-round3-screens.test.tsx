// QA round 3: the bell when «read» cannot be saved, the list asked for while an individual's workspace loads, and the
// sample video, which is downloaded only when it is played.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentProps, ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  markRead: vi.fn(),
  notifications: vi.fn(),
  picker: { ready: false, mode: "personal", personal: { data: undefined as unknown }, role: null },
  stored: "personal",
  listed: vi.fn(),
}));
vi.mock("@/lib/api/features", async (original) => ({
  ...(await original<typeof import("@/lib/api/features")>()),
  markNotificationsRead: m.markRead,
  fetchNotifications: m.notifications,
}));
vi.mock("@/features/libraries/orgPicker", () => ({ useOrgPicker: () => m.picker }));
vi.mock("@/features/libraries/workspace", async (original) => ({
  ...(await original<typeof import("@/features/libraries/workspace")>()),
  activeWorkspace: () => m.stored,
}));
vi.mock("@/lib/api/promotions", async (original) => ({
  ...(await original<typeof import("@/lib/api/promotions")>()),
  usePromotions: (f: object) => (m.listed("company", f), { isPending: true }),
}));
vi.mock("@/features/personal/PersonalLibrary", () => ({
  PersonalLibrary: () => (m.listed("personal"), (<p>personal list</p>)),
}));
vi.mock("@/lib/api/auth", async (original) => ({
  ...(await original<typeof import("@/lib/api/auth")>()),
  useAuth: () => ({ user: { id: "u1" }, session: null, ready: true }),
}));
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  // The menu gives its items a ref, a role and key handlers.
  Link: ({ children, ref, role, tabIndex }: ComponentProps<"a">) => (
    <a href="#x" {...{ ref, role, tabIndex }}>
      {children}
    </a>
  ),
  useNavigate: () => () => {},
  useSearch: () => ({}),
}));
import { NotificationsBell } from "@/components/layout/Notifications";
import { PromotionsListPage } from "@/features/promotions/PromotionsListPage";
import { I18nProvider } from "@/i18n";
import stages from "@/features/sample/stages.tsx?raw";

const show = (ui: ReactNode) =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <I18nProvider>{ui}</I18nProvider>
    </QueryClientProvider>,
  );

describe("the bell", () => {
  it("keeps the notifications unread, without an unhandled error, when «read» cannot be saved", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    m.notifications.mockResolvedValue([
      {
        id: "n1",
        kind: "check_done",
        payload: {},
        read_at: null,
        created_at: "2026-12-01",
        submission_id: null,
      },
    ]);
    m.markRead.mockRejectedValue(new Error("Failed to fetch"));
    show(<NotificationsBell />);
    const bell = await screen.findByRole("button", { name: /1/ });
    fireEvent.keyDown(bell, { key: "Enter" });
    await screen.findByRole("menu").catch(() => null);
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await waitFor(() => expect(m.markRead).toHaveBeenCalledWith(["n1"]));
    await new Promise((r) => setTimeout(r, 20));
    process.off("unhandledRejection", unhandled);
    expect(unhandled).not.toHaveBeenCalled();
    expect(screen.getByText("1")).toBeInTheDocument();
  });
});

describe("the list of advertisements", () => {
  it("asks for the individual's own list while the workspaces load, and never for the company list", () => {
    show(<PromotionsListPage />);
    expect(screen.getByText("personal list")).toBeInTheDocument();
    expect(m.listed.mock.calls.map((c) => c[0])).not.toContain("company");
  });
});

describe("the sample video", () => {
  it("is not downloaded before somebody plays it", () => {
    const videos = stages.match(/<video\b[\s\S]*?\/>/g) ?? [];
    expect(videos.length).toBeGreaterThan(1);
    for (const v of videos) expect(v).toContain('preload="none"');
  });
});
