// Citation integrity (D234). Structured citations come from the rule row only (evaluate.ts). Model-written free text
// (explanations, fixes, missing information) must not add legal provisions of its own: an article reference
// («المادة 12»، «مادة رقم 5»، "Article 7") that is not the cited rule's own article_ref is removed from the text and
// the finding is flagged for human review.
import { normalizeDigits } from "../rules/numbers.ts";

const NUM = "[0-9٠-٩۰-۹]+";
const ORDINAL = "(?:الأولى|الاولى|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)";
const AR_REF = new RegExp(
  `(?:(?:وفق(?:اً|ا)?|حسب|بحسب|بموجب|طبق(?:اً|ا)?)\\s+(?:ل)?)?(?:ال|لل)?ماد[ةه]\\s*(?:رقم\\s*)?(?:\\(\\s*${NUM}\\s*\\)|${NUM}(?:\\s*/\\s*${NUM})?|${ORDINAL})(?:\\s+من\\s+(?:ال)?(?:نظام|لائح[ةه]|ضوابط|قواعد)[^،.؛\\n)]*)?`,
  "g",
);
const EN_REF = /(?:(?:under|per|pursuant to|according to|in line with)\s+)?\b(?:Article|Art\.)\s*\d+[a-z]?(?:\(\d+\))?(?:\s+of\s+the\s+[^,.;\n)]*)?/gi;
/** Normalised form that still looks like an article reference (e.g. with diacritics the regex above does not take). */
const LOOSE_REF = /ماد[ةه]\s*(?:رقم\s*)?\(?\s*(\d+)|\barticle\s*(\d+)/gi;

const numbers = (s: string) => new Set((normalizeDigits(s).match(/\d+/g) ?? []).map(Number));

export interface ScrubResult {
  text: string;
  /** References removed from the text. */
  removed: string[];
  /** A reference-like phrase was seen but could not be removed safely: the finding needs a human. */
  flagged: boolean;
}

/** Removes article references whose numbers are not all in `articleRef` (the rule's own reference). */
export function scrubCitations(text: string, articleRef: string | null): ScrubResult {
  const allowed = numbers(articleRef ?? "");
  const removed: string[] = [];
  const keep = (ref: string) => {
    const n = numbers(ref);
    return n.size > 0 && [...n].every((x) => allowed.has(x));
  };
  let out = text.replace(AR_REF, (m) => (keep(m) ? m : (removed.push(m.trim()), "")));
  out = out.replace(EN_REF, (m) => (keep(m) ? m : (removed.push(m.trim()), "")));
  out = out.replace(/\(\s*\)/g, "").replace(/\s+([،,.؛;:])/g, "$1").replace(/^[\s،,؛;:]+/, "").replace(/\s{2,}/g, " ").trim();
  const plain = normalizeDigits(out).replace(/[ً-ْـ]/g, "");
  const flagged = [...plain.matchAll(LOOSE_REF)].some((m) => !allowed.has(Number(m[1] ?? m[2])));
  return { text: out, removed, flagged };
}
