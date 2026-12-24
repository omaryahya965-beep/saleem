import { describe, expect, it } from "vitest";
import { adAction, findingsLine, personalResult } from "@/features/personal/creator";
import { nextStep } from "@/features/personal/PersonalDashboard";
import { groupSources } from "@/features/enterprise/AskPage";
import type { VersionCard } from "@/lib/api/personal";

type V = {
  id: string;
  status: string;
  overall_status: string | null;
  kind?: string;
  media_deleted_at?: string;
};
const ad = (id: string, v: V | null, title = id) =>
  ({ id, title, current: v }) as unknown as Parameters<typeof personalResult>[0] & {
    id: string;
    title: string;
  };
const t = (k: string, p?: Record<string, string | number>) => `${k}${p ? JSON.stringify(p) : ""}`;

describe("creator loop model", () => {
  it("names the state of an ad from its current version", () => {
    expect(personalResult(ad("a", null)).key).toBe("none");
    expect(personalResult(ad("a", { id: "v", status: "queued", overall_status: null })).key).toBe(
      "unchecked",
    );
    expect(personalResult(ad("a", { id: "v", status: "failed", overall_status: null })).key).toBe(
      "failed",
    );
    expect(
      personalResult(ad("a", { id: "v", status: "transcribing", overall_status: null })).key,
    ).toBe("running");
    expect(personalResult(ad("a", { id: "v", status: "done", overall_status: "ready" })).key).toBe(
      "ready",
    );
    expect(
      personalResult(ad("a", { id: "v", status: "done", overall_status: "needs_fixes" })).key,
    ).toBe("needs_fixes");
    expect(personalResult(ad("a", { id: "v", status: "done", overall_status: "review" })).key).toBe(
      "review",
    );
  });

  it("offers the one action that moves an ad forward", () => {
    expect(adAction(ad("a", { id: "v", status: "done", overall_status: "needs_fixes" })).kind).toBe(
      "fix",
    );
    expect(adAction(ad("a", { id: "v", status: "done", overall_status: "review" })).kind).toBe(
      "fix",
    );
    expect(adAction(ad("a", { id: "v1", status: "failed", overall_status: null }))).toEqual({
      kind: "retry",
      versionId: "v1",
    });
    expect(adAction(ad("a", { id: "v2", status: "queued", overall_status: null }))).toEqual({
      kind: "start",
      versionId: "v2",
    });
    expect(adAction(ad("a", { id: "v", status: "analyzing", overall_status: null })).kind).toBe(
      "follow",
    );
    expect(adAction(ad("a", { id: "v", status: "done", overall_status: "ready" })).kind).toBe(
      "open",
    );
  });

  it("an ad whose file was deleted before its check offers no check that cannot run", () => {
    const gone = { kind: "video", media_deleted_at: "2026-12-01T00:00:00Z", overall_status: null };
    for (const status of ["queued", "failed"]) {
      const item = ad("g", { id: "vg", status, ...gone });
      expect(adAction(item).kind).toBe("open");
      expect(nextStep([item], t)).toBeNull();
    }
    // A written ad has no file to lose.
    expect(adAction(ad("g", { id: "vg", status: "queued", ...gone, kind: "text" })).kind).toBe(
      "start",
    );
  });

  it("next step: fix first, then a running check, then re-check a failed one in place", () => {
    const fix = ad("f", { id: "vf", status: "done", overall_status: "needs_fixes" });
    const run = ad("r", { id: "vr", status: "analyzing", overall_status: null });
    const failed = ad("x", { id: "vx", status: "failed", overall_status: null });
    const fresh = ad("q", { id: "vq", status: "queued", overall_status: null });
    const clean = ad("c", { id: "vc", status: "done", overall_status: "ready" });
    expect(nextStep([clean, failed, run, fix], t)?.to).toBe("/promotions/f/fix");
    expect(nextStep([clean, failed, run], t)?.to).toBe("/promotions/r");
    expect(nextStep([clean, fresh, failed], t)?.recheck).toEqual({
      versionId: "vx",
      mode: "retry",
    });
    expect(nextStep([clean, fresh], t)?.recheck).toEqual({ versionId: "vq", mode: "start" });
    expect(nextStep([clean], t)).toBeNull();
    expect(nextStep([], t)).toBeNull();
  });

  it("findings line uses the latest run's real counts and never invents one", () => {
    const card = (v: number | null, w: number | null) =>
      ({
        id: "v",
        kind: "text",
        durationSeconds: null,
        previewUrl: null,
        violations: v,
        warnings: w,
      }) as VersionCard;
    expect(findingsLine(undefined, "needs_fixes", t)).toBeNull();
    expect(findingsLine(card(null, null), "needs_fixes", t)).toBeNull();
    expect(findingsLine(card(1, 2), "running", t)).toBeNull();
    expect(findingsLine(card(0, 0), "ready", t)).toBe("personal.home.recent.clean");
    expect(findingsLine(card(1, 2), "needs_fixes", t)).toBe('me.findings{"v":1,"w":2}');
  });
});

describe("Ask SALEEM sources", () => {
  it("keeps the server's numbering and merges identical sources", () => {
    const s = (id: string) => ({ kind: "rule", id, title: id, detail: "", link: `/rules/${id}` });
    const g = groupSources([s("AI-01"), s("COM-01"), s("AI-01")]);
    expect(g.map((x) => [x.source.id, x.numbers])).toEqual([
      ["AI-01", [1, 3]],
      ["COM-01", [2]],
    ]);
  });
});
