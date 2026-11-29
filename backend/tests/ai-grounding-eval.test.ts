// Synthetic Arabic evaluation set (eval/synthetic-ar.json): evidence grounding and citation integrity, offline and
// repeatable. Every case is invented; expected statuses are the contract of pipeline/grounding.ts and citations.ts.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { groundFinding } from "../supabase/functions/_shared/pipeline/grounding.ts";
import { scrubCitations } from "../supabase/functions/_shared/pipeline/citations.ts";
import { extractTexts } from "../supabase/functions/_shared/pipeline/context.ts";
import type { DraftFinding, EvidenceStatus, TranscriptSegment } from "../supabase/functions/_shared/types.ts";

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
