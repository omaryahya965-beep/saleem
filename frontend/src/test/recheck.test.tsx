// QA round 3: «check again» on a finished personal ad announced a new check, but none was made. A finished, unchanged
// version is not checked again: the saved result stands, and the button says so.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentProps } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ calls: vi.fn(), message: vi.fn() }));
vi.mock("@/lib/supabase", () => ({
  supabase: {
    rpc: async (name: string) => (m.calls(name), { data: null, error: null }),
    functions: { invoke: async (name: string) => (m.calls(name), { error: null }) },
  },
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: ComponentProps<"a">) => <a href="#x">{children}</a>,
}));
vi.mock("@/components/ui", async (original) => ({
  ...(await original<typeof import("@/components/ui")>()),
  toast: { message: m.message, error: vi.fn(), success: vi.fn() },
}));
import { PersonalAdPanel } from "@/features/personal/PersonalAdPanel";
import { I18nProvider, translate } from "@/i18n";

const show = (status: string) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nProvider>
        <PersonalAdPanel
          {...({
            promotion: { id: "p1", title: "إعلان" },
            latest: { id: "v1", kind: "text", status, overall_status: "ready" },
          } as unknown as ComponentProps<typeof PersonalAdPanel>)}
        />
      </I18nProvider>
    </QueryClientProvider>,
  );

describe("«check again» on a personal ad", () => {
  beforeEach(() => vi.clearAllMocks());
  it("starts nothing for a finished version, and says why", () => {
    show("done");
    fireEvent.click(screen.getByTestId("personal-reanalyze"));
    expect(m.message).toHaveBeenCalledWith(translate("ar", "me.action.recheckSame"));
    expect(m.calls).not.toHaveBeenCalled();
  });
  it("retries a failed one", async () => {
    show("failed");
    fireEvent.click(screen.getByTestId("personal-reanalyze"));
    await waitFor(() => expect(m.calls).toHaveBeenCalledWith("analyze"));
    expect(m.calls).toHaveBeenCalledWith("retry_submission");
  });
});
