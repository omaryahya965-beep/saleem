// D216: database rules carry their PACK, not an authority or sector code. This maps every database rule to its
// authority (pack → rule_packs.authority, else its regulatory source), its rulebook sector, its source and its C3
// effective status (lib/rules/status.ts). It reads only database rows: there is no static fallback catalogue.
import type { Rule } from "@/lib/api/data";
import { effectiveStatus, type EffectiveStatus } from "@/lib/rules/status";

export interface PackRow {
  code: string;
  authority: string;
  name_ar: string;
  name_en: string;
}
export interface SourceRow {
  id: string;
  authority: string;
  title_ar: string;
  title_en: string | null;
  url: string;
  status: string;
  verification: string;
}

/** Columns added after the generated types (v0.1 rules, 20261118080100). Optional: older rows have none. */
type ExtraColumns = {
  check_mode?: string | null;
  /** article | document | homepage (generated column, 20261129130000). */
  citation_scope?: string | null;
  applicability_ar?: string | null;
  evidence_policy_ar?: string | null;
  /** Source verification (REG, 20261130100000): a separate axis from review_state and legal review. */
  source_verification?: string | null;
  source_verified_url?: string | null;
  source_title?: string | null;
  source_document_page?: number | null;
  source_verified_at?: string | null;
  source_version?: string | null;
  source_effective_date?: string | null;
  rulebook_version_id?: string | null;
};
export type RuleRowLike = Pick<
  Rule,
  | "id"
  | "code"
  | "pack"
  | "review_state"
  | "is_active"
  | "legal_status"
  | "title_ar"
  | "title_en"
  | "description_ar"
  | "description_en"
  | "summary_ar"
  | "summary_en"
  | "default_severity"
  | "article_ref"
  | "source_name"
  | "source_name_en"
  | "source_url"
  | "source_date"
  | "regulatory_source_id"
  | "official_text_ar"
  | "legal_reviewed_at"
  | "applicability"
  | "check_kind"
  | "content_triggers"
> &
  ExtraColumns;

/** Reference order of authorities (filters, groups, coverage ties). */
export const AUTHORITY_ORDER = [
  "GMEDIA",
  "MC",
  "SDAIA",
  "SFDA",
  "SAMA",
  "CMA",
  "IA",
  "REGA",
  "MT",
  "MOHU",
  "INTERNAL",
  "OTHER",
] as const;

/** Rulebook sector code of each pack. */
export const PACK_SECTOR: Record<string, string> = {
  "sa-bank": "BANK",
  "sa-sama-advertising": "BANK",
  "sa-cma": "CMA",
  "sa-cma-securities": "CMA",
  "sa-gen": "GEN",
  "sa-mc-ecommerce": "GEN",
  "sa-sale": "SALE",
  "sa-comp": "COMP",
  "sa-media": "MEDIA",
  "sa-gmedia-creators": "MEDIA",
  "sa-re": "RE",
  "sa-food": "FOOD",
  "sa-drug": "DRUG",
  "sa-dev": "DEV",
  "sa-cos": "COS",
  "sa-tr": "TR",
  "sa-hot": "HOT",
  "sa-pd": "PD",
  "sa-sdaia-ai": "AI",
  "sa-ia-insurance": "INS",
  "sa-haj": "HAJ",
  "sa-system": "SYS",
  "saleem-system": "SYS",
};
export const SECTOR_ORDER = [
  "MEDIA",
  "GEN",
  "SALE",
  "COMP",
  "AI",
  "PD",
  "BANK",
  "CMA",
  "INS",
  "RE",
  "FOOD",
  "DRUG",
  "DEV",
  "COS",
  "TR",
  "HOT",
  "HAJ",
  "SYS",
  "OTHER",
] as const;

export interface RuleView {
  id: string;
  code: string;
  status: EffectiveStatus;
  authority: string;
  sector: string;
  pack: string | null;
  packName: { ar: string; en: string } | null;
  title: { ar: string; en: string };
  summary: { ar: string | null; en: string | null };
  severity: string;
  articleRef: string | null;
  /** The linked regulatory source, or the rule's own citation when it has none. */
  source: {
    title: { ar: string; en: string | null };
    url: string | null;
    /** official_text_opened | official_status_unconfirmed | secondary_only | internal | null */
    verification: string | null;
    /** in_force | guideline | draft | superseded | unknown | null */
    status: string | null;
  } | null;
  sourceDate: string | null;
  officialTextAr: string | null;
  legalReviewedAt: string | null;
  applicability: Record<string, unknown>;
  applicabilityAr: string | null;
  evidencePolicyAr: string | null;
  checkMode: string | null;
  /** How precise the citation is: article | document | homepage; null when the column is not there yet. */
  citationScope: string | null;
  checkKind: string | null;
  triggers: string[];
  /** How the cited official source was verified (never a legal approval); null before the verification migration. */
  sourceCheck: {
    /** POLISH_CONTRACTS §6 state, or not_verified. */
    state: string;
    /** The official URL actually opened (may be more precise than source.url); null when none. */
    verifiedUrl: string | null;
    documentTitle: string | null;
    page: number | null;
    verifiedAt: string | null;
    version: string | null;
    effectiveDate: string | null;
  } | null;
  rulebookVersionId: string | null;
}

const text = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null);

export function toRuleViews(
  rules: RuleRowLike[],
  packs: PackRow[],
  sources: SourceRow[],
): RuleView[] {
  const pack = new Map(packs.map((p) => [p.code, p]));
  const source = new Map(sources.map((s) => [s.id, s]));
  return rules.map((r) => {
    const p = r.pack ? pack.get(r.pack) : undefined;
    const src = r.regulatory_source_id ? source.get(r.regulatory_source_id) : undefined;
    const status = effectiveStatus(r);
    // Same as public.rulebook_coverage(): the authority is the pack's, else OTHER.
    const authority = p?.authority || "OTHER";
    // v0.1 rows carry the rule code as their English title/description: that is not a translation, so the Arabic shows.
    const english = (v: string | null | undefined) => {
      const x = text(v);
      return x && x !== r.code ? x : null;
    };
    const ownTitle = text(r.source_name);
    const ownUrl = text(r.source_url);
    return {
      id: r.id,
      code: r.code,
      status,
      authority,
      sector: (r.pack && PACK_SECTOR[r.pack]) || "OTHER",
      pack: r.pack,
      packName: p ? { ar: p.name_ar, en: p.name_en } : null,
      title: { ar: r.title_ar, en: english(r.title_en) ?? r.title_ar },
      summary: {
        ar: text(r.summary_ar) ?? text(r.description_ar),
        en: english(r.summary_en) ?? english(r.description_en),
      },
      severity: r.default_severity,
      articleRef: text(r.article_ref),
      source: src
        ? {
            title: { ar: src.title_ar, en: text(src.title_en) },
            url: text(src.url),
            verification: src.verification,
            status: src.status,
          }
        : ownTitle || ownUrl
          ? {
              title: { ar: ownTitle ?? "", en: text(r.source_name_en) },
              url: ownUrl,
              verification: status === "system" ? "internal" : null,
              status: null,
            }
          : null,
      sourceDate: text(r.source_date),
      officialTextAr: text(r.official_text_ar),
      legalReviewedAt: r.legal_reviewed_at,
      applicability: (r.applicability ?? {}) as Record<string, unknown>,
      applicabilityAr: text(r.applicability_ar),
      evidencePolicyAr: text(r.evidence_policy_ar),
      checkMode: r.check_mode ?? null,
      citationScope: r.citation_scope ?? null,
      checkKind: r.check_kind,
      triggers: r.content_triggers ?? [],
      sourceCheck: r.source_verification
        ? {
            state: r.source_verification,
            verifiedUrl: text(r.source_verified_url),
            documentTitle: text(r.source_title),
            page: r.source_document_page ?? null,
            verifiedAt: r.source_verified_at ?? null,
            version: text(r.source_version),
            effectiveDate: r.source_effective_date ?? null,
          }
        : null,
      rulebookVersionId: r.rulebook_version_id ?? null,
    };
  });
}

/** Lower-cased text a search term is matched against (both languages, codes, authority, source). */
export function searchText(r: RuleView, labels: string[] = []): string {
  return [
    r.code,
    r.title.ar,
    r.title.en,
    r.summary.ar,
    r.summary.en,
    r.articleRef,
    r.authority,
    r.source?.title.ar,
    r.source?.title.en,
    ...labels,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}
