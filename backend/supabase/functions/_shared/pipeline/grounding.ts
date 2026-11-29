// Evidence grounding (C2, D234). Every quote a model finding claims is checked against what SALEEM actually holds:
// caption, post text, transcript segments, on-screen text (OCR), PDF text. Matching is tolerant of harmless
// differences (Arabic diacritics, tatweel, alef/yaa/taa-marbuta forms, punctuation, spacing, a missing prefix) but
// never invents a match: a quote that is not found, a timestamp outside the media or away from an attached frame or
// segment, or a quote found only in speech the transcriber was unsure of, is "unverified". Visual observations are
// accepted only when they point at a frame (or PDF page) that was actually sent: "model_visual".
import type { DraftFinding, EvidenceStatus, ExtractedText, SubmissionData } from "../types.ts";
import { normalizeArabic } from "../rules/arabic.ts";

export interface GroundingSources {
  kind: SubmissionData["kind"];
  texts: ExtractedText[];
  duration: number | null;
  /** Times (video/image) or page numbers (PDF) of the frames attached to batches that validated. */
  frameTimes: number[];
}

/** Seconds of tolerance between a finding's time and its segment / frame. */
export const TIME_TOLERANCE_S = 1.5;
/** Share of a quote's words that must appear in one source text when it is not an exact substring. */
export const TOKEN_OVERLAP = 0.8;

/** normalizeArabic + punctuation, quotes and ة/ه folded away, for quote comparison only. */
export function comparable(text: string): string {
  return normalizeArabic(text)
    .replace(/ة/g, "ه")
    .replace(/[«»“”„"'`´.,!?؟،؛:;()[\]{}<>\-–—…_*#@/\\|~^+=]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** One-letter Arabic prefixes and the article (و ف ب ل ال …) do not change the word for matching. */
const stem = (w: string) => {
  const s = w.replace(/^(وال|بال|فال|كال|لل|ال|و|ف|ب|ل)/, "");
  return s.length >= 2 ? s : w;
};

/** True when `quote` appears in `text`: exactly (after normalisation) or with ≥ 80 % of its words (quotes ≥ 3 words). */
export function quoteFound(quote: string, text: string): boolean {
  const q = comparable(quote);
  const t = comparable(text);
  if (q.length < 2 || !t) return false;
  if (t.includes(q)) return true;
  const words = q.split(" ").filter((w) => w.length >= 2);
  if (words.length < 3) return false;
  const have = new Set(t.split(" ").map(stem));
  return words.filter((w) => have.has(stem(w))).length / words.length >= TOKEN_OVERLAP;
}

const ABSENCE_TYPES = new Set(["missing_required", "needs_evidence", "unable_to_verify"]);

export function groundFinding(f: DraftFinding, src: GroundingSources): EvidenceStatus {
  if (f.source !== "llm") return "not_applicable";
  const { t_start, t_end } = f.evidence;
  const inMedia = (t: number | null) => t === null || (t >= 0 && (src.duration === null || src.duration <= 0 || t <= src.duration + 0.5));
  if (!inMedia(t_start) || !inMedia(t_end)) return "unverified";
  const quote = f.evidence.quote?.trim() ?? "";

  if (f.evidence.modality === "visual") {
    if (src.kind === "text") return "unverified";
    const ref = src.kind === "pdf" ? f.evidence.page ?? t_start : t_start;
    const onFrame = ref !== null && src.frameTimes.some((ft) => Math.abs(ft - ref) <= (src.kind === "pdf" ? 0 : TIME_TOLERANCE_S));
    if (onFrame) return "model_visual";
    // A "visual" finding that actually quotes text can still be grounded in that text.
    return quote && src.texts.some((x) => !x.uncertain && quoteFound(quote, x.text)) ? "verified" : "unverified";
  }

  // An absence (a missing disclosure…) has nothing to quote.
  if (!quote) return ABSENCE_TYPES.has(f.finding_type) ? "not_applicable" : "unverified";

  // The model's modality label is not trusted either way: the quote may be found in any source text.
  const hits = src.texts.filter((x) => quoteFound(quote, x.text));
  const confirmed = hits.filter((x) => !x.uncertain);
  if (!confirmed.length) return "unverified"; // not found, or only in speech the transcriber was unsure of
  // On-screen text (OCR) is written by the same model run: a quote found only there is the model's own reading of a
  // frame, not independent evidence. It is "model_visual" when that frame was actually sent, else unverified.
  const independent = confirmed.filter((x) => x.modality !== "on_screen_text");
  const timedOk = (xs: typeof confirmed) => t_start === null || xs.some((x) =>
    x.t_start === null || (t_start >= x.t_start - TIME_TOLERANCE_S && t_start <= (x.t_end ?? x.t_start) + TIME_TOLERANCE_S));
  // A timed quote must sit on a segment / frame that contains it; untimed sources (caption, post, PDF) do not care.
  if (independent.length && timedOk(independent)) return "verified";
  const ocr = confirmed.filter((x) => x.modality === "on_screen_text");
  const sentFrame = (t: number | null) => t !== null && src.frameTimes.some((ft) => Math.abs(ft - t) <= TIME_TOLERANCE_S);
  if (ocr.length && timedOk(ocr) && (sentFrame(t_start) || ocr.some((x) => sentFrame(x.t_start)))) return "model_visual";
  return "unverified";
}
