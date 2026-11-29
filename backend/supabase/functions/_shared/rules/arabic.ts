// Arabic text normalization used by every deterministic matcher, so patterns and input are
// compared in the same canonical form.

const DIACRITICS = /[ؐ-ًؚ-ٰٟۖ-ۭ]/g;
const TATWEEL = /ـ/g;
const ARABIC_INDIC = /[٠-٩]/g;
const PERSIAN_INDIC = /[۰-۹]/g;

/**
 * - strips harakat and tatweel
 * - unifies alef forms (أ إ آ ٱ → ا), ى → ي, ؤ → و, ئ → ي
 * - converts Arabic-Indic / Persian digits to Latin
 * - lowercases Latin and collapses whitespace
 * Keeps ة as-is (merging ة/ه causes false matches in claim phrases).
 */
export function normalizeArabic(input: string): string {
  return input
    .replace(DIACRITICS, "")
    .replace(TATWEEL, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(ARABIC_INDIC, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(PERSIAN_INDIC, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[：]/g, ":")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Negators (normalised form) that cancel a disclosure or a claim placed right after them. */
export const NEGATORS = new Set([
  "غير", "بدون", "بلا", "دون", "ليس", "ليست", "لا", "لم", "لن", "ما", "مو", "مش", "مب", "عدم", "مافي", "مافيه",
  "not", "no", "non", "without", "never",
]);

/**
 * True when `re` matches `norm` (normalizeArabic output) somewhere it is not negated: neither of the two words before
 * the match is a negator («غير مدفوع»، «بدون إعلان»، «لا يعالج»), and the match is not followed by «غير»/«بدون»
 * («إعلان غير مدفوع»). Negation-blind regexes made «تجربة غير مدفوعة» count as a paid-ad disclosure.
 */
export function affirmed(re: RegExp, norm: string): boolean {
  const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : `${re.flags}g`);
  for (const m of norm.matchAll(g)) {
    const before = norm.slice(0, m.index).trim().split(/\s+/).slice(-2).map((w) => w.replace(/^[#و]/, ""));
    if (before.some((w) => NEGATORS.has(w))) continue;
    const after = norm.slice((m.index ?? 0) + m[0].length).trim().split(/\s+/)[0] ?? "";
    if (after === "غير" || after === "بدون") continue;
    return true;
  }
  return false;
}
