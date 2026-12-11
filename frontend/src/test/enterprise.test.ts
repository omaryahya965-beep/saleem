import { describe, expect, it } from "vitest";
import { FEATURE_FLAGS, flagOn, flowLive, withFlag, type ReviewStep } from "@/lib/api/flows";

const step = (status: string) => ({ status }) as ReviewStep;

describe("feature flags", () => {
  it("are off unless exactly true", () => {
    expect(flagOn({ multi_level_approval: true }, "multi_level_approval")).toBe(true);
    expect(flagOn({ multi_level_approval: "true" }, "multi_level_approval")).toBe(false);
    expect(flagOn({}, "multi_level_approval")).toBe(false);
    expect(flagOn(null, "multi_level_approval")).toBe(false);
    expect(flagOn([true], "0")).toBe(false);
  });
  it("lists only flags with a working feature", () => {
    expect(FEATURE_FLAGS).toContain("multi_level_approval");
  });
  it("a toggle keeps every non-flag setting (R7: enabled_roles, saleem_fix_monthly_limit)", () => {
    const stored = {
      analytics: true,
      saleem_fix: false,
      enabled_roles: ["owner", "admin", "creator"],
      saleem_fix_monthly_limit: 75,
      some_future_key: { nested: "kept" },
    };
    const next = withFlag(stored, "saleem_fix", true);
    expect(next).toEqual({ ...stored, saleem_fix: true });
    expect(withFlag(next, "analytics", false)).toEqual({
      ...stored,
      saleem_fix: true,
      analytics: false,
    });
    expect(stored.saleem_fix).toBe(false); // the cached object is not mutated
  });
  it("a toggle on empty or malformed settings starts from an empty object", () => {
    expect(withFlag(null, "api", true)).toEqual({ api: true });
    expect(withFlag(undefined, "api", false)).toEqual({ api: false });
    expect(withFlag([1, 2], "api", true)).toEqual({ api: true });
  });
});

describe("flowLive", () => {
  it("is live while a step is open or waiting", () => {
    expect(flowLive([step("approved"), step("open")])).toBe(true);
    expect(flowLive([step("carried_forward"), step("waiting")])).toBe(true);
    expect(flowLive([step("approved"), step("approved")])).toBe(false);
    expect(flowLive([step("rejected"), step("skipped")])).toBe(false);
    expect(flowLive([])).toBe(false);
  });
});

describe("readability hints (advisory only)", () => {
  it("flags very long sentences and dense footnotes, nothing for short copy", async () => {
    const { readabilityHints } = await import("@/features/enterprise/readability");
    expect(readabilityHints("تمويل شخصي بمعدل 3.5%. قدّم الآن.")).toEqual([]);
    const long = Array.from({ length: 40 }, (_, i) => `كلمة${i}`).join(" ");
    expect(readabilityHints(long).map((h) => h.kind)).toEqual(["long_sentence"]);
    expect(
      readabilityHints("عرض خاص* حتى نهاية الشهر** بدون رسوم*** تطبق الشروط والأحكام").map(
        (h) => h.kind,
      ),
    ).toContain("dense_footnotes");
  });
});
