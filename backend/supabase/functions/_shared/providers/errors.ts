// Classifies AI provider (Gemini, OpenAI) failures into stable codes with Arabic/English messages, and says how the
// provider chain reacts to each code (failoverAction). Pure module: used by Edge Functions and unit tests.

export type ProviderErrorCode =
  | "missing_key" // Key not set in environment
  | "invalid_key" // 401
  | "no_access" // 403 — key valid but no access to the model/project/region
  | "model_not_found" // 404 — wrong model name or model not available to this key
  | "insufficient_quota" // 429 + insufficient_quota — no credit / billing
  | "rate_limited" // 429 otherwise
  | "bad_request" // 400 — e.g. unsupported audio format, missing parameter
  | "overloaded" // 503 UNAVAILABLE: the model is under high demand (Google says usually temporary)
  | "provider_down" // other 5xx, timeouts, network errors
  | "safety_blocked" // the provider refused the content for safety reasons: never bypassed by switching provider
  | "unsupported_capability" // this provider/model cannot take the input (e.g. a media type): the next one is tried
  | "invalid_output" // the answer stayed schema-invalid on every provider tried
  | "unknown";

export interface ProviderErrorInfo {
  code: ProviderErrorCode;
  status: number | null;
  /** Provider error.type / error.code (never contains secrets). */
  type: string | null;
  requestId: string | null;
  /** Provider message, truncated; safe to log server-side. */
  detail: string;
}

export function classifyProviderError(status: number | null, body: string, requestId: string | null = null): ProviderErrorInfo {
  let type: string | null = null;
  let message = body;
  try {
    const j = JSON.parse(body) as { error?: { type?: string; code?: string; message?: string } };
    type = j.error?.code || j.error?.type || null;
    message = j.error?.message ?? body;
  } catch {
    // non-JSON body
  }
  let code: ProviderErrorCode;
  // Google reports a bad/expired key as HTTP 400 INVALID_ARGUMENT with reason API_KEY_INVALID.
  if (status === 401 || /API_KEY_INVALID|API key not valid|API key expired/i.test(body)) code = "invalid_key";
  // OpenAI moderation refusals (HTTP 400 content_policy_violation). Never retried on another provider.
  else if (status === 400 && (type === "content_policy_violation" || /content[_ ]policy|safety system/i.test(message))) code = "safety_blocked";
  // Google reports exhausted prepaid credit / unavailable free tier / billing not enabled as HTTP 400 FAILED_PRECONDITION:
  // that is the provider's account, not the input, so the chain moves on to the next provider (OpenAI).
  else if (status === 400 && /FAILED_PRECONDITION|billing|prepay|credits? (are |is )?(depleted|exhausted)|quota/i.test(message + " " + body)) code = "insufficient_quota";
  else if (status === 403) code = "no_access";
  else if (status === 404 || (status === 400 && /is not supported for generateContent|models\/\S+ is not found/i.test(body))) code = "model_not_found";
  // Google: per-minute limits are transient; daily/zero/billing quota is not.
  else if (status === 429) code = /per.?minute/i.test(body) ? "rate_limited" : type === "insufficient_quota" || /quota|billing|credit|RESOURCE_EXHAUSTED/i.test(message + " " + body) ? "insufficient_quota" : "rate_limited";
  else if (status === 400 || status === 413 || status === 415 || status === 422) code = "bad_request";
  else if (status === 503) code = "overloaded";
  else if (status === null || status === 408 || status >= 500) code = "provider_down";
  else code = "unknown";
  // Never echo key material even if a provider message quotes it.
  const detail = message.replace(/sk-[A-Za-z0-9_-]{6,}/g, "sk-***").replace(/AIza[A-Za-z0-9_-]+/g, "[redacted-google-key]").slice(0, 300);
  return { code, status, type, requestId, detail };
}

export const PROVIDER_ERROR_MESSAGES: Record<ProviderErrorCode, { ar: string; en: string }> = {
  missing_key: {
    ar: "مزوّد التحليل غير مهيأ بعد. يرجى إعداد مفتاح API.",
    en: "The analysis provider is not configured yet. Please configure the API key.",
  },
  invalid_key: {
    ar: "تعذر التحقق من مفتاح مزوّد التحليل. يرجى التحقق من صحة المفتاح.",
    en: "Could not verify the analysis provider key. Please check the API key.",
  },
  no_access: {
    ar: "لا يملك حساب مزوّد التحليل صلاحية الوصول إلى النموذج المطلوب. أبلغ فريق سَليم.",
    en: "The analysis provider account has no access to the required model. Please contact the SALEEM team.",
  },
  model_not_found: {
    ar: "النموذج المحدد غير متاح أو لا يدعم هذا النوع من التحليل.",
    en: "The configured model is not available or does not support this analysis.",
  },
  insufficient_quota: {
    ar: "نفدت حصة الاستخدام المتاحة لدى مزوّدي التحليل. أعد المحاولة بعد تجدد الحصة اليومية أو بعد رفع الحد. ملفك محفوظ.",
    en: "The analysis providers' usage quota or credit is exhausted. Retry after the daily quota resets or the limit is raised. Your file is kept.",
  },
  rate_limited: {
    ar: "مزوّد التحليل مشغول حالياً. أعد المحاولة بعد دقيقة.",
    en: "The analysis provider is busy right now. Try again in a minute.",
  },
  bad_request: {
    ar: "رفض مزوّد التحليل الملف (صيغة أو إعدادات غير مدعومة). جرّب ملفاً آخر أو أعد المحاولة.",
    en: "The analysis provider rejected the file (unsupported format or settings). Try another file or retry.",
  },
  overloaded: {
    ar: "مزوّدو الذكاء الاصطناعي مزدحمون حالياً، ولم تنجح المحاولات التلقائية ولا المزوّد البديل. ملفك محفوظ؛ أعد المحاولة بعد دقيقة.",
    en: "The AI providers are overloaded right now; neither the automatic retries nor the fallback provider succeeded. Your file is kept; retry in a minute.",
  },
  safety_blocked: {
    ar: "رفض مزوّد التحليل هذا المحتوى وفق سياسات السلامة لديه. لم يُرسل إلى مزوّد آخر؛ يلزم فحصه بشرياً.",
    en: "The analysis provider declined this content under its safety policy. It was not sent to another provider; a human review is required.",
  },
  unsupported_capability: {
    ar: "لا يدعم أي مزوّد متاح هذا النوع من المحتوى أو هذه العملية.",
    en: "No configured provider supports this content type or operation.",
  },
  invalid_output: {
    ar: "لم يُرجع مزوّد التحليل نتيجة صالحة ضمن المحاولات المسموح بها، ولم تُنشأ نتائج غير مؤكدة.",
    en: "The analysis provider returned no valid result within the allowed attempts; no ungrounded findings were produced.",
  },
  provider_down: {
    ar: "خدمة الذكاء الاصطناعي غير متاحة مؤقتًا. حاول مرة أخرى.",
    en: "The AI analysis service is temporarily unavailable. Please retry shortly.",
  },
  unknown: {
    ar: "لم يكتمل الفحص. لم يتم إنشاء نتائج غير مؤكدة. أعد المحاولة.",
    en: "The analysis did not complete. No ungrounded findings were produced. Please retry.",
  },
};

/** Value stored in submissions.error_message; the UI translates `code:` values. */
export const errorToken = (code: ProviderErrorCode) => `code:provider_${code}`;

/**
 * How the provider chain reacts to a classified failure:
 * - stop: permanent for this input everywhere (bad input, safety refusal): thrown at once, never sent to another provider;
 * - skip_provider: the provider's credentials or project are unusable, so its other models are skipped too;
 * - skip_model: this model cannot serve the request (quota exhausted, unknown model, missing capability): next link;
 * - transient: overload, outage, timeout, network error, per-minute rate limit: next link, and again in a later round.
 */
export type FailoverAction = "stop" | "skip_provider" | "skip_model" | "transient";

export function failoverAction(code: ProviderErrorCode): FailoverAction {
  switch (code) {
    case "bad_request":
    case "safety_blocked":
      return "stop";
    case "missing_key":
    case "invalid_key":
    case "no_access":
      return "skip_provider";
    case "insufficient_quota":
    case "model_not_found":
    case "unsupported_capability":
      return "skip_model";
    default:
      return "transient";
  }
}
