// Deterministic (rule-based) checks over transcript, on-screen text, caption and post metadata.
// These never call a model; they are cheap, explainable and unit-tested with Arabic fixtures.

import type { Finding, OnScreenText, SubmissionData, TranscriptSegment } from "../types.ts";
import { affirmed, normalizeArabic } from "./arabic.ts";
import type { AudioMode } from "./speech.ts";

/** Window (seconds) in which a spoken/on-screen disclosure counts as "before the ad". */
export const DISCLOSURE_WINDOW_S = 5;

// Patterns operate on normalizeArabic() output and must be written in that form:
// no hamza seats (أإآ→ا, ئ→ي, ؤ→و), ى→ي, Latin digits, lowercase. Disclosures and claims are matched with affirmed()
// (arabic.ts): a negated phrase («غير مدفوع»، «بدون إعلان»، «لا يعالج») is neither a disclosure nor a claim.
export const DISCLOSURE_PATTERNS: RegExp[] = [
  /اعلان/,
  /مدفوع/,
  /برعايه|برعاية/,
  /شراكه مدفوعه|شراكة مدفوعة/,
  /(^|[\s#])ad(\b|$)/,
  /#ad\b/,
  /sponsored/,
  /paid (partnership|promotion)/,
];

// «معدّل» / «مولّد» alone are not an AI disclosure («معدل النسبة السنوي» is a rate, «مولدات» a generator); they count
// only together with «الذكاء الاصطناعي» / AI, which the patterns below already require.
export const AI_DISCLOSURE_PATTERNS: RegExp[] = [
  /ذكاء\s*اصطناعي/,
  /الذكاء\s*الاصطناعي/,
  /(^|[\s#])ai(\b|$)/,
  /ai[-\s]?(generated|edited)/,
];

/** `(كود|كوبون|code|خصم)\s*[:：]?\s*[A-Za-z0-9]{3,}` — run on raw text (case-sensitive code capture). */
export const DISCOUNT_CODE = /(كود|كوبون|code|خصم)\s*[:：]?\s*([A-Za-z0-9]{3,})/i;

export const PROMO_PATTERNS: RegExp[] = [
  /الرابط (في|ف) (البايو|البروفايل)/,
  /اللينك (في|ف) (البايو|البروفايل)/,
  /link in bio/,
  /اطلب(وا|ي)? (الحين|الان|من)/,
  /استخدم(وا|ي)? (الكود|كود)/,
  /(متوفر|متوفره) (في|عند)/,
  /سارع(وا)?/,
  /عرض (خاص|لفتره|لفترة)/,
];

const NUM_WORD = "(\\d+|واحد|اثنين|ثنين|ثلاث|اربع|خمس|ست|سبع|ثمان|تسع|عشر)[^\\s]*";

/** Health and financial absolute claims (COM-01). Each has a key used in tests. */
/** `negatable`: a negation right before the phrase cancels it («لا يعالج»، «النتائج غير مضمونة»). */
export const CLAIM_PATTERNS: { key: string; kind: "health" | "finance"; re: RegExp; negatable?: boolean }[] = [
  // Before the generic "guaranteed": a promised financing approval is a finance claim, not a health one.
  { negatable: true, key: "guaranteed_approval", kind: "finance", re: /موافقه مضمونه|موافقة مضمونة|قبول مضمون|تمويل مضمون|الموافقه مضمونه|الموافقة مضمونة/ },
  { negatable: true, key: "slimming", kind: "health", re: /ينحف|يحرق الدهون|يذوب الدهون/ },
  { negatable: true, key: "weight_loss", kind: "health", re: new RegExp(`تنزل(ين|ون|ي)?\\s*${NUM_WORD}\\s*(كيلو|كيلوات|كيلوهات|كغ|kg)`) },
  { negatable: true, key: "cures", kind: "health", re: /(يعالج|تعالج|يشفي|تشفي)|علاج نهايي|شفاء تام/ },
  // D188: absolute removal of a skin / body condition without the word «guaranteed» (eval false negative).
  {
    key: "absolute_result",
    kind: "health",
    re: /(يزيل|تزيل|يقضي علي|تقضي علي|يخلصك من|تخلصك من)[^.،]{0,25}(التصبغات|حب الشباب|البقع|التجاعيد|الهالات|السيلوليت|الدهون|القشر|الشيب|تساقط الشعر)[^.،]{0,40}(نهاييا|تماما|كليا|للابد)/,
  },
  { negatable: true, key: "guaranteed", kind: "health", re: /مضمون|مضمونه|مضمونة|نتيجه مضمونه|ضمان ?100/ },
  // D188: «آثار» as well as «أعراض», and «بلا» / «من غير» (eval false negative).
  { key: "no_side_effects", kind: "health", re: /(بدون|بلا|من غير|ما له|ما لها) (اي )?(اعراض|اثار) جانبي(ه|ة)/ },
  // D188: English absolute claims (the patterns above are Arabic only).
  { negatable: true, key: "english_absolute", kind: "health", re: /\bguaranteed?\b|\bno side[- ]effects?\b|\bclinically proven\b|\b100% (results?|effective)\b/ },
  { negatable: true, key: "guaranteed_profit", kind: "finance", re: /ربح مضمون|ارباح مضمونه|ارباح مضمونة|عايد مضمون/ },
  { negatable: true, key: "daily_return", kind: "finance", re: /عايد يومي|ارباح يوميه|ارباح يومية|دخل يومي مضمون/ },
];

/** Arabic/English wording per claim: the generic "guaranteed" pattern reads as health only for health products. */
function claimText(key: string, kind: "health" | "finance", category: string | null | undefined) {
  if (key === "guaranteed_approval")
    return {
      explanation_ar: "وعد بموافقة مضمونة على التمويل في محتوى ترويجي، بينما تخضع الموافقة للشروط وتقييم الجدارة الائتمانية.",
      explanation_en: "Promises guaranteed financing approval in promotional content, although approval depends on terms and a credit assessment.",
      fix_ar: "احذف وعد الموافقة المضمونة، واذكر أن الموافقة تخضع للشروط والأحكام وتقييم الجدارة الائتمانية.",
      fix_en: "Remove the guaranteed-approval promise and state that approval is subject to terms and a credit assessment.",
    };
  if (kind === "finance")
    return {
      explanation_ar: "ادعاء مالي بعائد أو ربح مضمون في محتوى ترويجي.",
      explanation_en: "Guaranteed financial return claim in promotional content.",
      fix_ar: "احذف وعود الربح المضمون، وأضف تنبيهاً واضحاً بالمخاطر.",
      fix_en: "Remove guaranteed-profit promises and add a clear risk notice.",
    };
  if ((key === "guaranteed" || key === "absolute_result" || key === "english_absolute") && category !== "health")
    return {
      explanation_ar: "ادعاء مطلق بنتيجة مضمونة في محتوى ترويجي.",
      explanation_en: "Absolute, guaranteed-outcome claim in promotional content.",
      fix_ar: "احذف وعد النتيجة المضمونة، واذكر الشروط أو العوامل التي تؤثر في النتيجة.",
      fix_en: "Remove the guaranteed-outcome promise and state the conditions that affect the outcome.",
    };
  return {
    explanation_ar: "ادعاء صحي مطلق أو مضمون النتيجة في محتوى ترويجي.",
    explanation_en: "Absolute or guaranteed health claim in promotional content.",
    fix_ar: "احذف وعود النتائج والضمان، واكتفِ بوصف تجربتك الشخصية مع توضيح أن النتائج تختلف.",
    fix_en: "Remove result and guarantee promises; describe your personal experience and note results vary.",
  };
}

interface TextSpan {
  t_start: number | null;
  t_end: number | null;
  raw: string;
  norm: string;
  evidence_type: "transcript" | "frame" | "caption";
}

function spans(sub: SubmissionData, segments: TranscriptSegment[], onScreen: OnScreenText[]): TextSpan[] {
  const out: TextSpan[] = [];
  for (const s of segments) out.push({ t_start: s.start, t_end: s.end, raw: s.text, norm: normalizeArabic(s.text), evidence_type: "transcript" });
  for (const o of onScreen) out.push({ t_start: o.t, t_end: o.t + 1, raw: o.text, norm: normalizeArabic(o.text), evidence_type: "frame" });
  const caption = [sub.caption, sub.kind === "text" ? sub.text_content ?? "" : ""].filter(Boolean).join("\n");
  if (caption) out.push({ t_start: null, t_end: null, raw: caption, norm: normalizeArabic(caption), evidence_type: "caption" });
  return out;
}

const any = (patterns: RegExp[], s: string) => patterns.some((p) => p.test(s));
/** Some pattern matches and is not negated. */
const anyAffirmed = (patterns: RegExp[], s: string) => patterns.some((p) => affirmed(p, s));

function quote(raw: string, max = 140): string {
  const t = raw.trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

export interface DeterministicResult {
  findings: Finding[];
  /** True when the content looks promotional (paid flag, discount code or promo phrase). */
  promotional: boolean;
  discountCodes: string[];
}

export function runDeterministicChecks(
  submission: SubmissionData,
  segments: TranscriptSegment[] = [],
  onScreen: OnScreenText[] = [],
  opts: { audioMode?: AudioMode | null } = {},
): DeterministicResult {
  const noSpeech = opts.audioMode === "music_no_speech" || opts.audioMode === "no_audio";
  const findings: Finding[] = [];
  const all = spans(submission, segments, onScreen);
  const caption = all.find((s) => s.evidence_type === "caption");
  const early = all.filter((s) => s.evidence_type !== "caption" && s.t_start !== null && s.t_start < DISCLOSURE_WINDOW_S);

  // --- Promotional signals ---------------------------------------------------
  const codeHits: { span: TextSpan; code: string }[] = [];
  for (const s of all) {
    const m = DISCOUNT_CODE.exec(s.raw);
    if (m?.[2]) codeHits.push({ span: s, code: m[2] });
  }
  const promoHits = all.filter((s) => any(PROMO_PATTERNS, s.norm));
  const promotional = submission.is_paid_ad || codeHits.length > 0 || promoHits.length > 0;

  // --- MAW-01: disclosure in caption or within the first 5 s (speech or on-screen) ----------
  const disclosed =
    (caption ? anyAffirmed(DISCLOSURE_PATTERNS, caption.norm) : false) || early.some((s) => anyAffirmed(DISCLOSURE_PATTERNS, s.norm));
  if (promotional && !disclosed) {
    const trigger = codeHits[0]?.span ?? promoHits[0];
    const reason = submission.is_paid_ad
      ? "تم تحديد «إعلان مدفوع»"
      : codeHits[0]
        ? `كود خصم «${codeHits[0].code}»`
        : "عبارة ترويجية";
    findings.push({
      rule_code: "MAW-01",
      severity: "violation",
      t_start: 0,
      t_end: DISCLOSURE_WINDOW_S,
      evidence_type: trigger?.evidence_type ?? "metadata",
      evidence_text: trigger ? quote(trigger.raw) : `${reason}، ولا توجد كلمة «إعلان» في الوصف أو أول ${DISCLOSURE_WINDOW_S} ثوانٍ`,
      explanation_ar: noSpeech
        ? `المقطع بدون كلام، لذا لا يتحقق الإفصاح إلا كتابةً: لا توجد كلمة «إعلان» على الشاشة في أول ${DISCLOSURE_WINDOW_S} ثوانٍ ولا في الوصف رغم أن المحتوى ترويجي (${reason}).`
        : `المحتوى ترويجي (${reason}) دون إفصاح صريح عن الإعلان في الوصف أو في أول ${DISCLOSURE_WINDOW_S} ثوانٍ.`,
      explanation_en: noSpeech
        ? `The clip has no speech, so disclosure must be written: no "ad" label on screen in the first ${DISCLOSURE_WINDOW_S} seconds or in the caption, although the content is promotional.`
        : `Promotional content without a clear ad disclosure in the caption or the first ${DISCLOSURE_WINDOW_S} seconds.`,
      fix_ar: noSpeech
        ? "أضف نصاً واضحاً «إعلان مدفوع» على الشاشة من الثانية الأولى، واكتب #إعلان في بداية الوصف."
        : "ابدأ المقطع بعبارة «إعلان مدفوع» واكتب #إعلان في بداية الوصف.",
      fix_en: noSpeech
        ? 'Add a clear on-screen "Paid ad" label from the first second and put #ad at the start of the caption.'
        : 'Open with "paid ad" and put #ad at the start of the caption.',
      confidence: 0.95,
      source: "deterministic",
    });
  }

  // --- COM-01: absolute health / finance claims --------------------------------------------
  for (const s of all) {
    for (const c of CLAIM_PATTERNS) {
      if (c.negatable ? !affirmed(c.re, s.norm) : !c.re.test(s.norm)) continue;
      const strong = promotional;
      findings.push({
        rule_code: "COM-01",
        severity: strong ? "violation" : "warning",
        t_start: s.t_start,
        t_end: s.t_end,
        evidence_type: s.evidence_type,
        evidence_text: quote(s.raw),
        ...claimText(c.key, c.kind, submission.product_category),
        confidence: strong ? 0.9 : 0.65,
        source: "deterministic",
      });
      break; // one COM-01 per span
    }
  }

  // --- Metadata rules -------------------------------------------------------------------------
  if (promotional && !submission.has_written_contract) {
    findings.push({
      rule_code: "MAW-03",
      severity: "warning",
      t_start: null,
      t_end: null,
      evidence_type: "metadata",
      evidence_text: "لا يوجد عقد مكتوب مع العلامة",
      explanation_ar: "محتوى ترويجي دون عقد أو اتفاق مكتوب مع الجهة المعلنة.",
      explanation_en: "Promotional content without a written agreement with the advertiser.",
      fix_ar: "وثّق الاتفاق مع العلامة كتابياً قبل النشر.",
      fix_en: "Put the brand agreement in writing before publishing.",
      confidence: 0.9,
      source: "deterministic",
    });
  }

  if (promotional && !submission.mawthooq_license_no?.trim()) {
    findings.push({
      rule_code: "MAW-04",
      severity: "warning",
      t_start: null,
      t_end: null,
      evidence_type: "metadata",
      evidence_text: "لم يُدخل رقم رخصة موثوق",
      explanation_ar: "لم يُدخل رقم رخصة موثوق لحساب ينشر محتوى ترويجياً.",
      explanation_en: "No Mawthooq license number provided for promotional content.",
      fix_ar: "تحقق من ربط حسابك برخصة موثوق وأدخل رقمها.",
      fix_en: "Make sure your account is linked to a Mawthooq license and enter its number.",
      confidence: 0.8,
      source: "deterministic",
    });
  }

  if (submission.ai_used) {
    const aiDisclosed =
      (caption ? anyAffirmed(AI_DISCLOSURE_PATTERNS, caption.norm) : false) || early.some((s) => anyAffirmed(AI_DISCLOSURE_PATTERNS, s.norm));
    if (!aiDisclosed) {
      findings.push({
        rule_code: "AI-01",
        severity: "violation",
        t_start: null,
        t_end: null,
        evidence_type: "metadata",
        evidence_text: "تم تحديد «استخدمت الذكاء الاصطناعي» دون إفصاح في الوصف",
        explanation_ar: "استُخدم الذكاء الاصطناعي في إنشاء المحتوى أو تعديله دون إفصاح واضح.",
        explanation_en: "AI was used to create or edit the content without a clear disclosure.",
        fix_ar: "أضف «المحتوى معدّل بالذكاء الاصطناعي» في الوصف أو على الشاشة في البداية.",
        fix_en: 'Add "AI-edited content" to the caption or on screen at the start.',
        confidence: 0.95,
        source: "deterministic",
      });
    }
  }

  return { findings, promotional, discountCodes: [...new Set(codeHits.map((c) => c.code))] };
}
