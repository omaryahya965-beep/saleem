import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/i18n";
import type { Submission } from "@/lib/api/data";

const invoke = vi.fn();
const rpc = vi.fn();
vi.mock("@/lib/supabase", () => ({
  supabase: {
    functions: { invoke: (...a: unknown[]) => invoke(...a) },
    rpc: (...a: unknown[]) => rpc(...a),
  },
}));
vi.mock("@/lib/api/auth", () => ({
  useAuth: () => ({ user: { id: "u1" }, session: null, ready: true }),
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: unknown }) => children,
}));

const { ProcessingView } = await import("@/features/reports/ProcessingView");

const failed = (id: string, error_message: string) =>
  ({
    id,
    user_id: "u1",
    status: "failed",
    progress: 40,
    current_step: "llm",
    error_message,
    heartbeat_at: null,
    title: "t",
    created_at: new Date().toISOString(),
  }) as unknown as Submission;

function view(sub: Submission) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nProvider initialLang="ar">
        <ProcessingView submission={sub} />
      </I18nProvider>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.useRealTimers();
  invoke.mockReset();
  rpc.mockReset();
});

describe("automatic retry after a temporary Gemini failure", () => {
  it("counts down and resumes the run by itself when Gemini is overloaded", async () => {
    vi.useFakeTimers();
    rpc.mockResolvedValue({ error: null });
    invoke.mockResolvedValue({ error: null });
    view(failed("s-overload", "code:provider_overloaded"));
    expect(screen.getByTestId("auto-retry")).toHaveTextContent("خلال 30 ثانية (المحاولة 1 من 5)");
    expect(rpc).not.toHaveBeenCalled();
    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });
    vi.useRealTimers();
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith("retry_submission", { _sid: "s-overload" }),
    );
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith("analyze", { body: { submission_id: "s-overload" } }),
    );
  });

  it("does not retry by itself when the daily quota is exhausted", () => {
    view(failed("s-quota", "code:provider_insufficient_quota"));
    expect(screen.queryByTestId("auto-retry")).toBeNull();
  });
});
