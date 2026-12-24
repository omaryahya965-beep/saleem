// QA round 2: a report's uploaded clip and frames. The findings never wait for the signed addresses, a refreshed report
// keeps the same addresses (a new one made the player start over), and an address on its way is not «deleted media».
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const createSignedUrls = vi.hoisted(() => vi.fn());
const fetchReport = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase", () => ({
  supabase: { storage: { from: () => ({ createSignedUrls }) } },
}));
vi.mock("@/lib/api/data", async (original) => ({
  ...(await original<typeof import("@/lib/api/data")>()),
  fetchReport,
  fetchSubmission: vi.fn(() => Promise.resolve({ id: "v1", status: "done" })),
  fetchRulebook: vi.fn(() => Promise.resolve([])),
}));
vi.mock("@/lib/api/rules", async (original) => ({
  ...(await original<typeof import("@/lib/api/rules")>()),
  fetchSources: vi.fn(() => Promise.resolve([])),
}));
import type { ReportBundle } from "@/lib/api/data";
import { qk, useReport } from "@/lib/api/hooks";

const bundle = (over: Partial<ReportBundle>) =>
  ({
    submission: { id: "v1" },
    findings: [],
    mediaUrl: null,
    frameUrls: new Map(),
    unsigned: null,
    ...over,
  }) as unknown as ReportBundle;

const setup = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  return { qc, ...renderHook(() => useReport("v1"), { wrapper }) };
};

describe("report media", () => {
  beforeEach(() => {
    createSignedUrls.mockReset();
    fetchReport.mockReset();
  });

  it("shows the report first, then the clip, and keeps its address when the report is refreshed", async () => {
    let answer = (_: unknown) => {};
    createSignedUrls.mockReturnValueOnce(new Promise((r) => (answer = r)));
    fetchReport.mockImplementation(() =>
      Promise.resolve(
        bundle({ unsigned: { file: "u/clip.mp4", frames: [{ id: "f1", path: "u/f1.jpg" }] } }),
      ),
    );
    const { qc, result } = setup();
    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(result.current.data).toMatchObject({ mediaUrl: null, mediaPending: true });

    act(() =>
      answer({
        data: [
          { path: "u/clip.mp4", signedUrl: "https://media/clip?1" },
          { path: "u/f1.jpg", signedUrl: "https://media/f1?1" },
        ],
      }),
    );
    await waitFor(() => expect(result.current.data?.mediaUrl).toBe("https://media/clip?1"));
    expect(result.current.data?.mediaPending).toBe(false);
    expect(result.current.data?.frameUrls.get("f1")).toBe("https://media/f1?1");

    await act(() => qc.invalidateQueries({ queryKey: qk.report("v1") }));
    expect(fetchReport).toHaveBeenCalledTimes(2);
    expect(createSignedUrls).toHaveBeenCalledTimes(1);
    expect(result.current.data?.mediaUrl).toBe("https://media/clip?1");
  });

  it("asks for nothing when the media ships with the app, or is deleted", async () => {
    fetchReport.mockResolvedValue(bundle({ mediaUrl: "/demo/clip.webm" }));
    const { result } = setup();
    await waitFor(() => expect(result.current.data?.mediaUrl).toBe("/demo/clip.webm"));
    expect(result.current.data?.mediaPending).toBeFalsy();
    expect(createSignedUrls).not.toHaveBeenCalled();
  });

  it("an address that cannot be signed ends the waiting (the page then says the media is gone)", async () => {
    createSignedUrls.mockResolvedValue({ data: null, error: { message: "not found" } });
    fetchReport.mockResolvedValue(bundle({ unsigned: { file: "u/clip.mp4", frames: [] } }));
    const { result } = setup();
    await waitFor(() => expect(result.current.data?.mediaPending).toBe(false));
    expect(result.current.data?.mediaUrl).toBeNull();
  });
});
