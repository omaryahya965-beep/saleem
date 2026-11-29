import { describe, expect, it } from "vitest";
import arModule from "@/i18n/modules/rb.ar.json";
import enModule from "@/i18n/modules/rb.en.json";
import { computeCoverage, coverageTotals } from "@/lib/rules/coverage";
import {
  EFFECTIVE_STATUSES,
  coverageBucket,
  effectiveSeverity,
  effectiveStatus,
  isEvaluated,
  statusTone,
} from "@/lib/rules/status";

const rule = (
  review_state: string,
  legal_status = "illustrative_pending_review",
  pack: string | null = "sa-gmedia-creators",
  is_active = true,
) => ({ review_state, legal_status, pack, is_active });

// C3 (docs/transformation/CONTRACTS.md): the frontend mirror of rule_effective_status.
describe("effectiveStatus (C3)", () => {
  it("follows the C3 table", () => {
    expect(
      effectiveStatus(rule("active", "illustrative_pending_review", "sa-gmedia-creators", false)),
    ).toBe("inactive");
    expect(effectiveStatus(rule("archived"))).toBe("archived");
    expect(effectiveStatus(rule("draft"))).toBe("draft");
    expect(effectiveStatus(rule("legal_review"))).toBe("legal_review");
    expect(effectiveStatus(rule("active", "illustrative_pending_review", "sa-system"))).toBe(
      "system",
    );
    expect(effectiveStatus(rule("active", "legally_reviewed", "saleem-system"))).toBe("system");
    expect(effectiveStatus(rule("active"))).toBe("applied_illustrative");
    expect(effectiveStatus(rule("active", "legally_reviewed"))).toBe("applied");
    expect(effectiveStatus(rule("advisory"))).toBe("advisory");
    expect(effectiveStatus(rule("advisory", "legally_reviewed"))).toBe("advisory");
  });
  it("inactive wins over every review state", () => {
    for (const s of ["draft", "legal_review", "advisory", "active", "archived"])
      expect(effectiveStatus(rule(s, "legally_reviewed", "sa-cos", false))).toBe("inactive");
  });
  it("is_active alone never makes a rule applied (the old «سارية ومطبقة» bug)", () => {
    expect(effectiveStatus(rule("draft", "legally_reviewed", "sa-sama-advertising", true))).toBe(
      "draft",
    );
  });
  it("never presents an unknown legal status as legally reviewed, and an unknown state as evaluated", () => {
    expect(effectiveStatus(rule("active", "something_else"))).toBe("applied_illustrative");
    expect(effectiveStatus(rule("pending_review"))).toBe("draft");
    expect(effectiveStatus(rule("superseded"))).toBe("draft");
    expect(isEvaluated(effectiveStatus(rule("superseded")))).toBe(false);
  });
});

describe("isEvaluated / tone / severity", () => {
  it("evaluates exactly system, applied, applied_illustrative and advisory", () => {
    expect(EFFECTIVE_STATUSES.filter(isEvaluated).sort()).toEqual(
      ["advisory", "applied", "applied_illustrative", "system"].sort(),
    );
  });
  it("gives every status a tone, a coverage bucket, and caps advisory at a warning", () => {
    for (const s of EFFECTIVE_STATUSES) {
      expect(["green", "amber", "neutral", "outline"]).toContain(statusTone(s));
      expect(["applied", "advisory", "notApplied", "excluded"]).toContain(coverageBucket(s));
    }
    expect(statusTone("advisory")).toBe("amber");
    expect(effectiveSeverity("advisory", "violation")).toBe("warning");
    expect(effectiveSeverity("applied", "violation")).toBe("violation");
  });
  it("has an Arabic and English label and hint for every status", () => {
    for (const s of EFFECTIVE_STATUSES) {
      expect(arModule.rb.status[s]).toBeTruthy();
      expect(enModule.rb.status[s]).toBeTruthy();
      expect(arModule.rb.statusHint[s]).toBeTruthy();
      expect(enModule.rb.statusHint[s]).toBeTruthy();
    }
  });
});

describe("coverage (same rows, same status)", () => {
  const rows = computeCoverage(
    [
      { authority: "GMEDIA", status: "applied_illustrative" },
      { authority: "GMEDIA", status: "applied" },
      { authority: "GMEDIA", status: "draft" },
      { authority: "SAMA", status: "advisory" },
      { authority: "SAMA", status: "legal_review" },
      { authority: "SAMA", status: "archived" },
      { authority: "MOHU", status: "archived" },
      { authority: "INTERNAL", status: "system" },
      { authority: "SFDA", status: "draft" },
    ],
    ["GMEDIA", "SAMA", "SFDA"],
  );
  it("counts applied / advisory / not yet applied per authority; archived and system checks are left out", () => {
    expect(rows.map((r) => r.authority)).toEqual(["GMEDIA", "SAMA", "SFDA"]);
    expect(rows[0]).toMatchObject({
      applied: 2,
      illustrative: 1,
      advisory: 0,
      notApplied: 1,
      total: 3,
    });
    expect(rows[1]).toMatchObject({ applied: 0, advisory: 1, notApplied: 1, total: 2 });
    expect(rows[2]).toMatchObject({ applied: 0, advisory: 0, notApplied: 1 });
  });
  it("totals add up", () => {
    expect(coverageTotals(rows)).toEqual({
      applied: 2,
      illustrative: 1,
      advisory: 1,
      notApplied: 3,
      total: 6,
    });
  });
});
