import { describe, expect, it } from "vitest";
import { searchText, toRuleViews, type RuleRowLike } from "@/features/rulebook/enrich";

// D216: database rules carry a pack, not an authority; the rulebook maps them, with the C3 status.
const PACKS = [
  { code: "sa-gmedia-creators", authority: "GMEDIA", name_ar: "موثوق", name_en: "Mawthooq" },
  { code: "sa-cos", authority: "SFDA", name_ar: "", name_en: "" },
  { code: "sa-system", authority: "INTERNAL", name_ar: "", name_en: "" },
];
const SOURCES = [
  {
    id: "gmedia-mawthooq",
    authority: "GMEDIA",
    title_ar: "موثوق",
    title_en: null,
    url: "https://example.org/m",
    status: "in_force",
    verification: "secondary_only",
  },
];
const rule = (
  code: string,
  pack: string | null,
  review_state: string,
  regulatory_source_id: string | null = null,
  extra: Partial<RuleRowLike> = {},
) =>
  ({
    id: code,
    code,
    pack,
    review_state,
    is_active: true,
    legal_status: "illustrative_pending_review",
    regulatory_source_id,
    title_ar: `عنوان ${code}`,
    title_en: "",
    description_ar: "وصف",
    description_en: "Description",
    summary_ar: null,
    summary_en: null,
    default_severity: "violation",
    article_ref: null,
    source_name: "",
    source_name_en: null,
    source_url: "",
    source_date: null,
    official_text_ar: null,
    legal_reviewed_at: null,
    applicability: {},
    check_kind: null,
    content_triggers: [],
    ...extra,
  }) as RuleRowLike;

describe("rulebook enrichment", () => {
  const out = toRuleViews(
    [
      rule("MAW-01", "sa-gmedia-creators", "active", "gmedia-mawthooq"),
      rule("COS-01", "sa-cos", "draft"),
      rule("SYS-CLAIMS", "sa-system", "active"),
      rule("LEGACY", null, "active", null, { source_name: "مصدر", source_url: "https://x.gov.sa" }),
    ],
    PACKS,
    SOURCES,
  );
  it("maps each rule to its authority and sector from the pack", () => {
    expect(out.map((r) => r.authority)).toEqual(["GMEDIA", "SFDA", "INTERNAL", "OTHER"]);
    expect(out.map((r) => r.sector)).toEqual(["MEDIA", "COS", "SYS", "OTHER"]);
    expect(out[0]!.packName).toEqual({ ar: "موثوق", en: "Mawthooq" });
  });
  it("uses the C3 status: an active-but-illustrative rule is never «applied», drafts stay drafts", () => {
    expect(out.map((r) => r.status)).toEqual([
      "applied_illustrative",
      "draft",
      "system",
      "applied_illustrative",
    ]);
  });
  it("carries the linked source, or the rule's own citation, never an invented one", () => {
    expect(out[0]!.source).toMatchObject({
      url: "https://example.org/m",
      verification: "secondary_only",
    });
    expect(out[1]!.source).toBeNull();
    expect(out[3]!.source).toMatchObject({ url: "https://x.gov.sa", verification: null });
  });
  it("falls back to the Arabic title and description only where the English is missing", () => {
    expect(out[0]!.title.en).toBe("عنوان MAW-01");
    expect(out[0]!.summary).toEqual({ ar: "وصف", en: "Description" });
  });
  it("search covers codes, both languages and extra labels", () => {
    expect(searchText(out[0]!, ["Media"])).toContain("maw-01");
    expect(searchText(out[0]!, ["Media"])).toContain("media");
  });
  it("treats the rule code used as an English placeholder as no translation", () => {
    const [v] = toRuleViews(
      [
        rule("SA-BANK-022", "sa-cos", "advisory", null, {
          title_en: "SA-BANK-022",
          description_en: "SA-BANK-022",
        }),
      ],
      PACKS,
      SOURCES,
    );
    expect(v!.title.en).toBe("عنوان SA-BANK-022");
    expect(v!.summary.en).toBeNull();
    expect(v!.status).toBe("advisory");
  });
});
