import { describe, expect, it } from "vitest";
import {
  categoryCounts,
  categoryOf,
  EMPTY_FILTER,
  filterRules,
  neighbours,
  sourceCheckTone,
  statusGroup,
} from "@/features/rulebook/categories";
import { toRuleViews, type RuleRowLike } from "@/features/rulebook/enrich";

const row = (
  code: string,
  pack: string,
  review_state: string,
  extra: Partial<RuleRowLike> = {},
): RuleRowLike =>
  ({
    id: code,
    code,
    pack,
    review_state,
    is_active: true,
    legal_status: "illustrative_pending_review",
    title_ar: `عنوان ${code}`,
    title_en: `Title ${code}`,
    description_ar: null,
    description_en: null,
    summary_ar: code === "MAW-01" ? "أفصح عن الإعلان" : null,
    summary_en: null,
    default_severity: "violation",
    article_ref: null,
    source_name: null,
    source_name_en: null,
    source_url: null,
    source_date: null,
    regulatory_source_id: null,
    official_text_ar: null,
    legal_reviewed_at: null,
    applicability: {},
    check_kind: "llm",
    content_triggers: [],
    ...extra,
  }) as RuleRowLike;

const packs = [
  { code: "sa-gmedia-creators", authority: "GMEDIA", name_ar: "", name_en: "" },
  { code: "sa-sama-advertising", authority: "SAMA", name_ar: "", name_en: "" },
  { code: "sa-food", authority: "SFDA", name_ar: "", name_en: "" },
  { code: "sa-haj", authority: "MOHU", name_ar: "", name_en: "" },
  { code: "sa-system", authority: "INTERNAL", name_ar: "", name_en: "" },
];
const rules = toRuleViews(
  [
    row("MAW-01", "sa-gmedia-creators", "active"),
    row("SAMA-ADV-01", "sa-sama-advertising", "advisory", {
      source_verification: "direct_article_verified",
      source_document_page: 6,
      source_verified_url: "https://rulebook.sama.gov.sa/ar/node/1727",
    }),
    row("SA-FOOD-001", "sa-food", "draft"),
    row("SA-HAJ-001", "sa-haj", "archived"),
    row("SYS-CLAIMS", "sa-system", "active"),
  ],
  packs,
  [],
);

describe("rules page explorer", () => {
  it("maps rules to practical categories and plain status groups", () => {
    const by = Object.fromEntries(rules.map((r) => [r.code, r]));
    expect(categoryOf(by["MAW-01"]!)).toBe("creators");
    expect(categoryOf(by["SAMA-ADV-01"]!)).toBe("finance");
    expect(categoryOf(by["SA-FOOD-001"]!)).toBe("health");
    expect(categoryOf(by["SYS-CLAIMS"]!)).toBe("saleem");
    expect(statusGroup("applied_illustrative")).toBe("checked");
    expect(statusGroup("system")).toBe("checked");
    expect(statusGroup("advisory")).toBe("advisory");
    expect(statusGroup("draft")).toBe("reference");
    expect(statusGroup("legal_review")).toBe("reference");
    expect(statusGroup("archived")).toBe("archived");
    expect(statusGroup("inactive")).toBe("archived");
  });

  it("hides archived rules by default, lists checked rules first", () => {
    expect(filterRules(rules, EMPTY_FILTER).map((r) => r.code)).toEqual([
      "MAW-01",
      "SYS-CLAIMS",
      "SAMA-ADV-01",
      "SA-FOOD-001",
    ]);
    expect(filterRules(rules, { ...EMPTY_FILTER, status: "archived" }).map((r) => r.code)).toEqual([
      "SA-HAJ-001",
    ]);
    // searching finds an archived rule by its code
    expect(filterRules(rules, { ...EMPTY_FILTER, q: "haj-001" }).map((r) => r.code)).toEqual([
      "SA-HAJ-001",
    ]);
    expect(categoryCounts(rules).get("travel")).toBeUndefined();
  });

  it("filters by category, organisation sector, authority and search", () => {
    expect(filterRules(rules, { ...EMPTY_FILTER, cat: "finance" }).map((r) => r.code)).toEqual([
      "SAMA-ADV-01",
    ]);
    expect(
      filterRules(
        rules,
        { ...EMPTY_FILTER, cat: "sector" },
        { sectorAuthorities: ["SAMA", "SFDA"] },
      ).map((r) => r.code),
    ).toEqual(["SAMA-ADV-01", "SA-FOOD-001"]);
    expect(filterRules(rules, { ...EMPTY_FILTER, auth: "GMEDIA" }).map((r) => r.code)).toEqual([
      "MAW-01",
    ]);
    expect(filterRules(rules, { ...EMPTY_FILTER, q: "أفصح" }).map((r) => r.code)).toEqual([
      "MAW-01",
    ]);
    expect(
      filterRules(rules, { ...EMPTY_FILTER, q: "food" }, { labels: () => [] }).map((r) => r.code),
    ).toEqual(["SA-FOOD-001"]);
  });

  it("gives previous and next rule in the list on screen", () => {
    const list = filterRules(rules, EMPTY_FILTER);
    expect(neighbours(list, "MAW-01")).toMatchObject({
      index: 0,
      prev: null,
      next: { code: "SYS-CLAIMS" },
    });
    expect(neighbours(list, "SA-FOOD-001").next).toBeNull();
    expect(neighbours(list, "NOPE")).toMatchObject({ index: -1, prev: null, next: null });
  });

  it("carries the source verification as its own axis, separate from status", () => {
    const sama = rules.find((r) => r.code === "SAMA-ADV-01")!;
    expect(sama.status).toBe("advisory");
    expect(sama.sourceCheck).toMatchObject({ state: "direct_article_verified", page: 6 });
    expect(rules.find((r) => r.code === "MAW-01")!.sourceCheck).toBeNull();
    expect(sourceCheckTone("direct_article_verified")).toBe("green");
    expect(sourceCheckTone("relevant_incomplete")).toBe("amber");
    expect(sourceCheckTone("internal_system_check")).toBe("neutral");
    expect(sourceCheckTone(null)).toBe("neutral");
  });
});
