import { describe, expect, it } from "vitest";
import { pipeline } from "@/features/org/pipeline";

describe("org home pipeline (counts by stage, never estimated)", () => {
  it("groups statuses into stages and keeps unknown ones in «other»", () => {
    const p = pipeline({
      draft: 2,
      pending_review: 1,
      in_review: 2,
      escalated: 1,
      approved: 4,
      conditionally_approved: 1,
      rejected: 1,
      withdrawn: 3,
    });
    expect(Object.fromEntries(p.map((s) => [s.stage, s.n]))).toEqual({
      draft: 2,
      review: 4,
      changes: 0,
      approved: 5,
      rejected: 1,
      other: 3,
    });
    expect(p.reduce((n, s) => n + s.n, 0)).toBe(15);
  });

  it("links a stage to the list filter only when one status makes it up", () => {
    const p = pipeline({ draft: 2, in_review: 3, approved: 1, conditionally_approved: 1 });
    const by = Object.fromEntries(p.map((s) => [s.stage, s.status]));
    expect(by["draft"]).toBe("draft");
    expect(by["review"]).toBe("in_review");
    expect(by["approved"]).toBeNull();
    expect(by["changes"]).toBeNull();
  });
});
