import { describe, expect, it } from "vitest";
import {
  companyRuleHref,
  isCompanyRuleCode,
  normalizeRuleCode,
  normalizeVersionId,
  officialSourceHref,
  ruleHref,
  ruleLinkProps,
  ruleShareUrl,
} from "@/lib/rules/links";

const V = "22222222-2222-2222-2222-222222222222";

describe("rule deep links", () => {
  it("builds the stable path for regulatory rules", () => {
    expect(ruleHref("SAMA-ADV-01")).toBe("/rules/SAMA-ADV-01");
    expect(ruleHref("  MAW-01 ")).toBe("/rules/MAW-01");
    expect(ruleHref("CMA-CMI-35-RETAIL")).toBe("/rules/CMA-CMI-35-RETAIL");
    expect(ruleLinkProps("CNT-01")).toEqual({
      to: "/rules/$code",
      params: { code: "CNT-01" },
      search: {},
    });
  });

  it("pins the historic rulebook version of a report", () => {
    expect(ruleHref("MAW-01", { version: V })).toBe(`/rules/MAW-01?v=${V}`);
    expect(ruleLinkProps("MAW-01", { version: V.toUpperCase() })?.search).toEqual({ v: V });
    // a malformed version is dropped, never passed through
    expect(ruleHref("MAW-01", { version: "1; drop table" })).toBe("/rules/MAW-01");
    expect(ruleHref("MAW-01", { version: null })).toBe("/rules/MAW-01");
  });

  it("never gives company (INT-*) rules a public link", () => {
    expect(isCompanyRuleCode("INT-ACME-01")).toBe(true);
    expect(isCompanyRuleCode("int-acme-01")).toBe(true);
    expect(ruleHref("INT-ACME-01")).toBeNull();
    expect(ruleLinkProps("int-x", { version: V })).toBeNull();
    expect(ruleShareUrl("INT-ACME-01", "https://saleem.sa")).toBeNull();
    expect(companyRuleHref("INT-ACME-01")).toBe("/company-rules");
    expect(companyRuleHref("MAW-01")).toBeNull();
  });

  it("rejects values that are not rule codes", () => {
    for (const bad of ["", "   ", "../admin", "a/b", "x y", "<script>", "'", null, undefined])
      expect(ruleHref(bad as string)).toBeNull();
    expect(normalizeRuleCode("SA-BANK-022")).toBe("SA-BANK-022");
    expect(normalizeVersionId("nope")).toBeUndefined();
  });

  it("builds an absolute share URL", () => {
    expect(ruleShareUrl("MAW-01", "https://saleem.sa/")).toBe("https://saleem.sa/rules/MAW-01");
  });

  it("opens the verified official source first, http(s) only", () => {
    expect(
      officialSourceHref({
        source_verified_url: "https://a.gov.sa/x.pdf",
        source_url: "https://b",
      }),
    ).toBe("https://a.gov.sa/x.pdf");
    expect(officialSourceHref({ source_verified_url: null, source_url: "https://b.gov.sa" })).toBe(
      "https://b.gov.sa",
    );
    expect(officialSourceHref({ source_url: "javascript:alert(1)" })).toBeNull();
    expect(officialSourceHref({})).toBeNull();
  });
});
