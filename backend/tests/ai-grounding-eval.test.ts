// Synthetic Arabic evaluation set (eval/synthetic-ar.json): evidence grounding and citation integrity, offline and
// repeatable. Every case is invented; expected statuses are the contract of pipeline/grounding.ts and citations.ts.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { groundFinding } from "../supabase/functions/_shared/pipeline/grounding.ts";
import { scrubCitations } from "../supabase/functions/_shared/pipeline/citations.ts";
import { extractTexts } from "../supabase/functions/_shared/pipeline/context.ts";
import { evaluate } from "../supabase/functions/_shared/pipeline/evaluate.ts";
import { buildContext } from "../supabase/functions/_shared/pipeline/context.ts";
import { releaseRules } from "../eval/rules-v2.ts";
import { PACKS } from "../eval/live.ts";
import type { DraftFinding, EvidenceStatus, SubmissionData, TranscriptSegment } from "../supabase/functions/_shared/types.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const data = JSON.parse(fs.readFileSync(path.resolve(here, "../eval/synthetic-ar.json"), "utf8")) as {
  sources: { kind: "video"; duration: number; frameTimes: number[]; caption: string; segments: TranscriptSegment[]; ocr: { t: number; text: string }[] };
  grounding: { id: string; finding: { modality: string; quote: string; t_start: number | null; finding_type?: string }; expected: EvidenceStatus }[];
  citations: { id: string; text: string; article_ref: string | null; removed: number; flagged: boolean }[];
  live: { id: string }[];
};

const src = data.sources;
const sources = {
  kind: src.kind,
  duration: src.duration,
  frameTimes: src.frameTimes,
  texts: extractTexts({ caption: src.caption, kind: src.kind, text_content: null } as never, src.segments, src.ocr),
};

const finding = (f: (typeof data.grounding)[number]["finding"]): DraftFinding => ({
  rule_code: "COM-01", finding_type: (f.finding_type ?? "potential_risk") as DraftFinding["finding_type"], severity: "violation",
  confidence: 0.9, source: "llm",
  evidence: { modality: f.modality as DraftFinding["evidence"]["modality"], quote: f.quote, t_start: f.t_start, t_end: f.t_start === null ? null : f.t_start + 1, page: null },
  explanation_ar: "x", explanation_en: "x", missing_information_ar: null, suggested_fix_ar: "y", suggested_fix_en: "y",
} as DraftFinding);

describe("synthetic Arabic set: evidence grounding", () => {
  it("has a meaningful number of cases, all synthetic, ids unique", () => {
    expect(data.grounding.length).toBeGreaterThanOrEqual(15);
    expect(new Set(data.grounding.map((c) => c.id)).size).toBe(data.grounding.length);
  });
  for (const c of data.grounding) {
    it(`${c.id} → ${c.expected}`, () => {
      expect(groundFinding(finding(c.finding), sources)).toBe(c.expected);
    });
  }
});

describe("model «missing» claims contradicted by SALEEM's own checks (seen live, 2026-11-29)", () => {
  const text = "#إعلان زيت الأعشاب الطبيعي يعالج تساقط الشعر نهائياً ويشفي القشرة من أول استخدام";
  const sub = { id: "c", is_demo: false, kind: "text", caption: "", text_content: text, platform: "x", product_category: "health", is_paid_ad: true,
    has_written_contract: true, ai_used: false, mawthooq_license_no: "MW-2026-44444", status: "analyzing", progress: 0, current_step: "llm", duration_seconds: null } as unknown as SubmissionData;
  const rules = releaseRules();
  const ctx = buildContext({ submission: sub, promotion: null, product: null, orgSettings: null, packs: PACKS, orgPacks: [] });
  const model = (findings: unknown[]) => ({ schema_version: 2, classification: { is_advertisement: "yes", language: "ar", detected_product_type: null }, signals: [], ocr: [], claims_detected: [], rule_results: [{ rule_code: "MAW-01", outcome: "failed", reason: "" }], findings }) as never;
  const maw01 = { rule_code: "MAW-01", finding_type: "missing_required", severity: "violation", confidence: 0.9, source: "llm",
    evidence: { modality: "caption", quote: text, t_start: null, t_end: null, page: null },
    explanation_ar: "لا يوجد إفصاح", explanation_en: "No disclosure", missing_information_ar: null, suggested_fix_ar: "أضف #إعلان", suggested_fix_en: "Add #ad" };
  const run = (findings: unknown[], s = sub) => evaluate({
    ctx, rules, texts: extractTexts(s, [], []), legacy: { submission: s, segments: [], onScreen: [], audioMode: null },
    model: model(findings), modelStatus: "ok", media: { transcriptionFailed: false, framesTotal: 0, framesAnalyzed: 0, batchesFailed: 0 },
  });

  it("MAW-01 «missing» on a post that starts with «#إعلان» is a warning for human review, never a violation", () => {
    const r = run([maw01]);
    const f = r.findings.find((x) => x.rule_code === "MAW-01");
    expect(f).toMatchObject({ severity: "warning", evidence_status: "unverified", source: "llm" });
    expect(r.ruleChecks.find((c) => c.rule_code === "MAW-01")?.outcome).toBe("needs_human_review");
  });

  it("without the disclosure, the deterministic MAW-01 violation stands", () => {
    const bare = { ...sub, text_content: text.replace("#إعلان ", "") } as SubmissionData;
    const r = run([maw01], bare);
    expect(r.findings.find((x) => x.rule_code === "MAW-01")).toMatchObject({ severity: "violation", source: "deterministic" });
  });
});

describe("synthetic Arabic set: citation integrity", () => {
  for (const c of data.citations) {
    it(`${c.id}: ${c.removed} reference(s) removed`, () => {
      const r = scrubCitations(c.text, c.article_ref);
      expect(r.removed).toHaveLength(c.removed);
      expect(r.flagged).toBe(c.flagged);
      for (const ref of r.removed) expect(r.text).not.toContain(ref);
    });
  }
});
