// SALEEM analyze — resumable analysis pipeline.
//
// POST { submission_id }  with the user's JWT.
// Verifies the caller owns the submission and that its media paths are its own, reserves the analysis allowance
// (ai_reserve, ref = submission id, so a resume reuses it), replies 202 immediately and runs the steps in the
// background. Each step persists its output, so a retry resumes after the last finished step:
//   1. transcribe   — audio track → Arabic segments with timestamps (provider chain: Gemini, then OpenAI Whisper)
//   2. llm          — frames (1/s, ≤60, ≤768 px) + transcript + caption → findings + on-screen text (provider chain)
//   3. deterministic— regex checks over transcript, on-screen text, caption and metadata
//   4. merge        — ground evidence, validate rule codes, downgrade weak evidence, dedupe within 3 s, status
// Progress, errors, providers and models (with the fallback trace), prompt/rulebook versions, durations, tokens and
// cost are stored; the reservation is settled with the real provider consumption (ai_settle).

import { type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.117.3";
import { serviceClient } from "../_shared/clients.ts";
import { evaluate, legacyFindingType, type MergedFinding, type RuleCheckResult } from "../_shared/pipeline/evaluate.ts";
import { expandSector, relevantAuthorities } from "../_shared/rules/sectors.ts";
import { buildContext, extractTexts, type PackRow, type ProductRow, type PromotionRow } from "../_shared/pipeline/context.ts";
import { ocrToOnScreen, type ModelOutputV2 } from "../_shared/pipeline/schema-v2.ts";
import { matchCarryForward, type PrevFinding } from "../_shared/pipeline/carry.ts";
import { selectRules, type RuleOverride } from "../_shared/rules/applicability.ts";
import type { LibClaim, LibDisclaimer } from "../_shared/claims/match.ts";
import { analysisProfile, promptVersion, SchemaError } from "../_shared/pipeline/schema.ts";
import { analysisEngine, primaryModel, testProviderMode } from "../_shared/providers/index.ts";
import { ProviderError, type AnalysisEngine } from "../_shared/providers/types.ts";
import { errorToken } from "../_shared/providers/errors.ts";
import { Ledger, type LedgerSnapshot } from "../_shared/providers/ledger.ts";
import { TEST_MODEL } from "../_shared/providers/deterministic.ts";
import { noteSpending, reserve, settle, type Reservation } from "../_shared/usage.ts";
import { MEDIA_PATH_ERROR, mediaPathsValid } from "../_shared/media/paths.ts";
import { runDeterministicChecks } from "../_shared/rules/deterministic.ts";
import type { AudioMode, AudioProbe } from "../_shared/rules/speech.ts";
import { ASSESSED, runTranscription, TRANSCRIPTION_VERSION, type ReusableTranscript, type TranscriptionOutcome, type TranscriptionStatus } from "../_shared/pipeline/transcription.ts";
import type { AnalysisContext, Finding, OnScreenText, RuleRow, SubmissionData, TranscriptSegment } from "../_shared/types.ts";
import { corsHeaders, json, log } from "../_shared/http.ts";
import { evidencePath, pixelateRgba } from "../_shared/media/blur.ts";
import { Image } from "https://deno.land/x/imagescript@1.3.0/mod.ts";
import { checkEmail, emailProvider } from "../_shared/notify.ts";
import { internalRuleRows, rulebookId, type InternalRule } from "../_shared/rules/internal.ts";
import { effectiveStatus, isEvaluated } from "../_shared/rules/status.ts";

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

const env = (k: string) => Deno.env.get(k);
const MAX_FRAMES = 62; // 1/s up to 60 + first/last
const CANCELLED = "cancelled_by_user";
/** A worker whose heartbeat is older than this is presumed dead and may be replaced (resume). */
const STALE_HEARTBEAT_MS = 45_000;
/** Heartbeat interval while the pipeline runs (well under STALE_HEARTBEAT_MS). */
const HEARTBEAT_EVERY_MS = 15_000;

type Db = SupabaseClient;

class Cancelled extends Error {}
/** Another worker has taken this check over (cancelled and retried, or presumed dead): stop, and touch nothing. */
class Superseded extends Error {}
/** The analysis is stored, the advertisement's own file is still being uploaded: the check waits, it has not failed. */
class OriginalPending extends Error {}
/** The advertisement's own file never arrived: no report without its original. */
class OriginalMissing extends Error {}
const UPLOAD_INCOMPLETE = "code:upload_incomplete";

/** Stored in submissions.error_message as a code the UI translates (Arabic/English). */
function errorMessageFor(e: unknown): string {
  if (e instanceof ProviderError && e.info) return errorToken(e.info.code);
  if (e instanceof ProviderError) return errorToken("unknown");
  if (e instanceof SchemaError) return errorToken("invalid_output");
  if (e instanceof OriginalMissing) return UPLOAD_INCOMPLETE;
  return "code:pipeline_unexpected";
}

/**
 * Moves the submission forward and refreshes the heartbeat, unless the user cancelled it or another worker claimed it
 * (every claim raises `attempts`). One conditional statement, so neither a cancellation nor a newer worker's result can
 * be overwritten by a late stage of this one.
 */
async function setProgress(db: Db, sub: SubV2, patch: Record<string, unknown>) {
  for (let attempt = 1; ; attempt++) {
    const { data, error } = await db.from("submissions").update({ ...patch, heartbeat_at: new Date().toISOString() }).eq("id", sub.id).eq("attempts", sub.attempts ?? 0)
      .or(`error_message.is.null,error_message.neq.${CANCELLED}`).select("id").maybeSingle();
    if (data) return;
    if (!error) break;
    // Progress is cosmetic, an outcome is not: a report that is ready must not stay «in progress».
    if (patch.status !== "done" && patch.status !== "queued") return;
    if (attempt >= 3) throw error;
    await new Promise((r) => setTimeout(r, 500 * attempt));
  }
  const { data: now } = await db.from("submissions").select("attempts").eq("id", sub.id).maybeSingle();
  throw now && now.attempts !== (sub.attempts ?? 0) ? new Superseded() : new Cancelled();
}

/** How long the pipeline waits at the very end for an original file the browser is still uploading. */
const ORIGINAL_WAIT_MS = 30_000;
/** How long after its creation a version's original can still be uploading. */
const UPLOAD_WINDOW_MS = 15 * 60_000;

/** The stored original of the submission is there (metadata only, nothing is downloaded). */
async function originalStored(db: Db, path: string): Promise<boolean> {
  const at = path.lastIndexOf("/");
  for (let attempt = 1; ; attempt++) {
    const { data, error } = await db.storage.from("media").list(path.slice(0, at), { limit: 10, search: path.slice(at + 1) });
    // A failed lookup is not a missing file.
    if (!error || attempt >= 3) return (data ?? []).some((f) => f.name === path.slice(at + 1));
    await new Promise((r) => setTimeout(r, 300 * attempt));
  }
}

/** A worker that was replaced during a long provider call must not write over its successor's run or transcript. */
async function assertOwner(db: Db, sub: SubV2) {
  const { data } = await db.from("submissions").select("attempts").eq("id", sub.id).maybeSingle();
  if (data && data.attempts !== (sub.attempts ?? 0)) throw new Superseded();
}

/**
 * Waits for an original the browser is still sending. When it takes longer, the check is put back in the queue with a
 * note and this worker stops (OriginalPending): the browser starts it again once the file is stored, and it goes on from
 * the stored analysis. False: the file is missing and no upload can still be running.
 */
async function waitForOriginal(db: Db, sub: SubV2, path: string): Promise<boolean> {
  const { created_at, media_deleted_at } = sub as SubV2 & { created_at?: string; media_deleted_at?: string | null };
  if (await originalStored(db, path)) return true;
  if (media_deleted_at || Date.now() - new Date(created_at ?? 0).getTime() > UPLOAD_WINDOW_MS) return false;
  for (const until = Date.now() + ORIGINAL_WAIT_MS; Date.now() < until;) {
    await new Promise((r) => setTimeout(r, 1_000));
    if (await originalStored(db, path)) return true;
    await setProgress(db, sub, {});
  }
  await setProgress(db, sub, { status: "queued", error_message: UPLOAD_INCOMPLETE });
  // Stored between the last look and the note: the browser saw a running check and will not start it again.
  if (!(await originalStored(db, path))) throw new OriginalPending("the original file is still being uploaded");
  await setProgress(db, sub, { status: "analyzing", error_message: null });
  return true;
}

/**
 * Stores a pixelated copy of every evidence frame and points the frame row at it (blurred = true).
 * Frames can show people, including minors, so no unblurred evidence ever reaches the browser.
 * Returns the frames that could not be blurred: the caller unlinks them from the findings once those are stored, so a
 * raw frame is never shown (unlinking here could run before the findings existed and change nothing).
 */
async function blurEvidenceFrames(db: Db, folder: string, frameIds: string[]): Promise<string[]> {
  const failed: string[] = [];
  if (!frameIds.length) return failed;
  const { data: rows } = await db.from("frames").select("id, image_path, blurred").in("id", frameIds);
  await Promise.all((rows ?? []).filter((row) => !row.blurred).map(async (row) => {
    try {
      const { data: blob, error } = await db.storage.from("media").download(row.image_path);
      if (error || !blob) throw error ?? new Error("missing frame");
      const img = await Image.decode(new Uint8Array(await blob.arrayBuffer()));
      pixelateRgba(img.bitmap, img.width, img.height);
      const path = evidencePath(folder, row.id);
      const up = await db.storage.from("media").upload(path, await img.encodeJPEG(70), { contentType: "image/jpeg", upsert: true });
      if (up.error) throw up.error;
      const stored = await db.from("frames").update({ image_path: path, blurred: true }).eq("id", row.id);
      if (stored.error) throw stored.error;
    } catch (e) {
      log("evidence_blur_failed", { frame_id: row.id, error: String((e as Error)?.message ?? e).slice(0, 200) });
      failed.push(row.id as string);
    }
  }));
  return failed;
}

/**
 * The transcript of an earlier version of the SAME advertisement whose audio is byte for byte the same (hashes computed
 * by the server from the stored files), made by the same instruction and by the model in use now. Anything uncertain,
 * partial or flagged for review is transcribed again. A caption-only revision then pays for no second transcription.
 */
async function reusableTranscript(db: Db, sub: SubV2, hash: string, model: string | null): Promise<ReusableTranscript | null> {
  if (!sub.promotion_id || !model) return null;
  const { data: versions } = await db.from("submissions").select("id").eq("promotion_id", sub.promotion_id).eq("status", "done").neq("id", sub.id)
    .order("created_at", { ascending: false }).limit(5);
  const ids = (versions ?? []).map((v) => v.id as string);
  if (!ids.length) return null;
  const { data: runs } = await db.from("analysis_runs").select("submission_id, transcription:step_outputs->transcription, version:step_outputs->>transcription_version")
    .in("submission_id", ids).eq("status", "done").order("started_at", { ascending: false }).limit(10);
  const match = ((runs ?? []) as unknown as { submission_id: string; version: string | null; transcription: Partial<TranscriptionOutcome> | null }[]).find((r) =>
    r.version === TRANSCRIPTION_VERSION && r.transcription?.audio_sha256 === hash && r.transcription.status === "completed" && !r.transcription.review && r.transcription.model === model);
  if (!match) return null;
  const { data: row } = await db.from("transcripts").select("segments, uncertain_segments").eq("submission_id", match.submission_id).maybeSingle();
  const segments = (row?.segments as TranscriptSegment[] | undefined) ?? [];
  if (!segments.length || row?.uncertain_segments) return null;
  return { segments, provider: match.transcription!.provider!, model: match.transcription!.model!, seconds: 0 };
}

async function listFrames(db: Db, folder: string): Promise<{ t: number; path: string }[]> {
  const { data } = await db.storage.from("media").list(`${folder}/frames`, { limit: 200, sortBy: { column: "name", order: "asc" } });
  return (data ?? [])
    .filter((f) => /^\d+\.jpg$/.test(f.name))
    .map((f) => ({ t: Number(f.name.replace(".jpg", "")) / 1000, path: `${folder}/frames/${f.name}` }))
    .sort((a, b) => a.t - b.t)
    .slice(0, MAX_FRAMES);
}

/** PDF pages rendered in the browser: {folder}/pages/0001.jpg … (t = page number, at most 30 pages). */
async function listPages(db: Db, folder: string): Promise<{ t: number; path: string }[]> {
  const { data } = await db.storage.from("media").list(`${folder}/pages`, { limit: 100, sortBy: { column: "name", order: "asc" } });
  return (data ?? [])
    .filter((f) => /^\d{4}\.jpg$/.test(f.name))
    .map((f) => ({ t: Number(f.name.slice(0, 4)), path: `${folder}/pages/${f.name}` }))
    .sort((a, b) => a.t - b.t)
    .slice(0, 30);
}

/** Text layer extracted in the browser ({folder}/pages/text.json: [{page, text}]). Empty when absent. */
async function loadPdfText(db: Db, folder: string): Promise<{ page: number; text: string }[]> {
  const { data } = await db.storage.from("media").download(`${folder}/pages/text.json`);
  if (!data) return [];
  try {
    const rows = JSON.parse(await data.text()) as { page: number; text: string }[];
    return Array.isArray(rows) ? rows.filter((r) => Number.isInteger(r.page) && typeof r.text === "string").slice(0, 30) : [];
  } catch {
    return [];
  }
}

/** In-app notification + email (respecting the profile's notify_email). Never throws. */
async function notifyUser(db: Db, sub: SubmissionData & { user_id: string; title?: string | null }, ok: boolean, status: string | null) {
  try {
    await db.from("notifications").insert({
      user_id: sub.user_id,
      kind: ok ? "check_done" : "check_failed",
      submission_id: sub.id,
      payload: { title: sub.title ?? "", overall_status: status },
    });
    const { data: profile } = await db.from("profiles").select("notify_email, preferred_lang").eq("id", sub.user_id).maybeSingle();
    if (profile?.notify_email === false) return;
    const { data: u } = await db.auth.admin.getUserById(sub.user_id);
    if (!u?.user?.email) return;
    const base = env("APP_URL") ?? "https://saleem.app";
    const msg = checkEmail({ ok, title: sub.title || "—", status, url: `${base}/checks/${sub.id}`, lang: profile?.preferred_lang === "en" ? "en" : "ar" });
    await emailProvider(env).send({ to: u.user.email, ...msg });
  } catch (e) {
    log("notify_failed", { submission_id: sub.id, error: (e as Error).message });
  }
}

// ---------------------------------------------------------------------------------------------
// v2 helpers: context, rule rows, legacy model output, carry-forward
// ---------------------------------------------------------------------------------------------
type SubV2 = SubmissionData & { user_id: string; attempts?: number | null; parent_id?: string | null; promotion_id?: string | null; org_id?: string | null; version_no?: number | null };

/** Review timeline + metrics: analysis_done / analysis_failed (service role). Never throws. */
async function analysisEvent(db: Db, sub: { id: string; promotion_id?: string | null; org_id?: string | null }, type: string, payload: Record<string, unknown>) {
  if (!sub.promotion_id) return;
  const { error } = await db.from("review_events").insert({ org_id: sub.org_id ?? null, promotion_id: sub.promotion_id, submission_id: sub.id, event_type: type, payload });
  if (error) log("review_event_failed", { submission_id: sub.id, error: error.message });
}

/** Org libraries for the claims/disclaimers checks and rule overrides (Phase 5). Personal promotions: none. */
/** Active internal rules of the org, only when features.internal_rules is on. */
async function loadInternalRules(db: Db, orgId: string | null): Promise<InternalRule[]> {
  if (!orgId) return [];
  const { data: settings } = await db.from("org_settings").select("features").eq("org_id", orgId).maybeSingle();
  if ((settings?.features as Record<string, unknown> | null)?.["internal_rules"] !== true) return [];
  const { data } = await db.from("internal_rules").select("id, code, title_ar, instruction_ar, severity, status, version").eq("org_id", orgId).eq("status", "active");
  return (data ?? []) as InternalRule[];
}

async function loadLibrary(db: Db, orgId: string | null, promotionId: string | null) {
  if (!orgId) return { claims: [], disclaimers: [], linkedClaimIds: [], overrides: [] };
  const [claims, disclaimers, links, overrides] = await Promise.all([
    db.from("claims").select("id, claim_key, version, name, text_ar, status, product_ids, channels, communication_types").eq("org_id", orgId).neq("status", "archived"),
    db.from("disclaimers").select("id, name, text_ar, product_types, channels, communication_types, required_by_rule_codes, check_prominence").eq("org_id", orgId).eq("status", "active"),
    promotionId ? db.from("promotion_claims").select("claim_id").eq("promotion_id", promotionId) : Promise.resolve({ data: [] }),
    db.from("org_rule_overrides").select("rule_code, applicability_patch").eq("org_id", orgId).is("archived_at", null),
  ]);
  return {
    claims: (claims.data ?? []) as LibClaim[],
    disclaimers: (disclaimers.data ?? []) as LibDisclaimer[],
    linkedClaimIds: ((links.data ?? []) as { claim_id: string }[]).map((l) => l.claim_id),
    overrides: (overrides.data ?? []) as RuleOverride[],
  };
}

/**
 * D213: read-only regulatory coverage of a personal promotion. Every supported authority is considered; per authority
 * the run reports: evaluated (its verified rules were checked), manual_verification (only document/reviewer checks),
 * unable_to_evaluate (checks could not run on the media), not_applicable (no verified rule applies to this context),
 * insufficient_coverage (no verified active rule yet; drafts are never applied). `relevant` marks authorities the
 * advertisement's sector (selected or detected in the content) and context point to.
 */
const AUTHORITIES = ["GMEDIA", "MC", "SDAIA", "SFDA", "SAMA", "CMA", "IA", "MT", "REGA", "MOHU"] as const;
function authorityCoverage(
  ctx: AnalysisContext,
  rules: RuleRow[],
  result: { ruleChecks: RuleCheckResult[]; contentSectors?: string[]; findings: { rule_code: string; severity: string }[] },
  aiUsed: boolean,
) {
  const packAuthority = ctx.packAuthority ?? {};
  const checks = new Map(result.ruleChecks.map((c) => [c.rule_id, c]));
  const contentSectors = result.contentSectors ?? [];
  // D217: the context sector is the advertisement's product sector when it has one (organisations), else the selected one.
  const selectedSector = ctx.product?.sector ?? ctx.sector ?? null;
  const relevant = new Set(relevantAuthorities(ctx, [...expandSector(selectedSector), ...contentSectors], aiUsed));
  const MANUAL = new Set(["document_required", "reviewer_checklist", "workflow_rule"]);
  const authorities = AUTHORITIES.map((authority) => {
    const own = rules.filter((r) => r.pack && packAuthority[r.pack] === authority);
    // C3: advisory rules are evaluated (capped at warning) and counted with the active ones, and reported apart.
    const active = own.filter((r) => isEvaluated(effectiveStatus(r)));
    const advisory = own.filter((r) => effectiveStatus(r) === "advisory").length;
    const drafts = own.filter((r) => r.review_state === "draft" || r.review_state === "legal_review").length;
    const ch = active.map((r) => checks.get(r.id)).filter((x): x is RuleCheckResult => Boolean(x));
    const failed = ch.filter((x) => x.outcome === "failed");
    const failedCodes = new Set(failed.map((x) => x.rule_code));
    const sev = result.findings.filter((f) => failedCodes.has(f.rule_code));
    const excluded = ch.filter((x) => x.outcome === "not_applicable");
    const reasons: Record<string, number> = {};
    for (const x of excluded) { const k = x.reason ?? "other"; reasons[k] = (reasons[k] ?? 0) + 1; }
    const evaluated = ch.filter((x) => x.outcome === "passed" || x.outcome === "failed" || x.outcome === "needs_human_review").length;
    const manual = ch.filter((x) => x.outcome === "unable_to_verify" && MANUAL.has(x.reason ?? "")).length;
    const unable = ch.filter((x) => (x.outcome === "unable_to_verify" && !MANUAL.has(x.reason ?? "")) || x.outcome === "not_evaluated").length;
    const status = !active.length
      ? "insufficient_coverage"
      : evaluated
        ? "evaluated"
        : manual
          ? "manual_verification"
          : unable || ch.length < active.length
            ? "unable_to_evaluate"
            : "not_applicable";
    return {
      authority,
      status,
      relevant: relevant.has(authority),
      active_rules: active.length,
      advisory_rules: advisory,
      draft_rules: drafts,
      evaluated,
      manual,
      unable,
      failed_rules: failed.map((x) => x.rule_code),
      applicable: ch.length - excluded.length,
      violations: sev.filter((f) => f.severity === "violation").length,
      warnings: sev.filter((f) => f.severity !== "violation").length,
      excluded: excluded.length,
      excluded_reasons: reasons,
    };
  });
  return {
    mode: "automatic_all",
    scope: ctx.orgId ? "organization" : "personal",
    selected_sector: selectedSector,
    content_sectors: contentSectors,
    sector_mismatch: contentSectors.filter((s) => !expandSector(selectedSector).includes(s)),
    authorities,
    packs: ctx.enabledPacks.map((p) => ({ code: p.code, reason: p.reason })),
  };
}

/** Builds the AnalysisContext from the promotion, its product, org settings and pack settings. */
async function loadContext(db: Db, sub: SubV2): Promise<AnalysisContext> {
  const { data: promotion } = sub.promotion_id
    ? await db.from("promotions").select("*").eq("id", sub.promotion_id).maybeSingle()
    : { data: null };
  const orgId = (promotion?.org_id as string | null) ?? sub.org_id ?? null;
  const [productRes, settingsRes, packsRes, orgPacksRes] = await Promise.all([
    promotion?.product_id ? db.from("products").select("*").eq("id", promotion.product_id).maybeSingle() : Promise.resolve({ data: null }),
    orgId ? db.from("org_settings").select("sector, brand_aliases").eq("org_id", orgId).maybeSingle() : Promise.resolve({ data: null }),
    db.from("rule_packs").select("code, default_sectors, enabled_by_default, always_enabled, authority"),
    orgId ? db.from("org_rule_packs").select("pack_code, enabled, include_draft_rules").eq("org_id", orgId) : Promise.resolve({ data: [] }),
  ]);
  return buildContext({
    submission: sub,
    promotion: (promotion as PromotionRow | null) ?? null,
    product: (productRes.data as ProductRow | null) ?? null,
    orgSettings: (settingsRes.data as { sector: string | null; brand_aliases: string[] } | null) ?? null,
    packs: (packsRes.data ?? []) as PackRow[],
    orgPacks: (orgPacksRes.data ?? []) as { pack_code: string; enabled: boolean; include_draft_rules: boolean }[],
  });
}

function toRuleRow(r: Record<string, unknown>, sources: Map<string, string>): RuleRow {
  const source = (r.regulatory_source_id as string | null) ?? null;
  return {
    id: r.id as string,
    code: r.code as string,
    category: r.category as string,
    pack: (r.pack as string | null) ?? null,
    regulatory_source_id: source,
    source_status: source ? sources.get(source) ?? null : null,
    article_ref: (r.article_ref as string | null) ?? null,
    title_ar: r.title_ar as string,
    title_en: r.title_en as string,
    summary_ar: (r.summary_ar as string | null) ?? (r.description_ar as string | null) ?? null,
    summary_en: (r.summary_en as string | null) ?? (r.description_en as string | null) ?? null,
    // Rows without a v2 kind (older releases) behave as today: evaluated by both the checks and the model.
    check_kind: ((r.check_kind as RuleRow["check_kind"]) ?? "hybrid"),
    deterministic_check: (r.deterministic_check as string | null) ?? null,
    finding_type_on_fail: (r.finding_type_on_fail as RuleRow["finding_type_on_fail"]) ?? null,
    default_severity: r.default_severity as RuleRow["default_severity"],
    applicability: (r.applicability as RuleRow["applicability"]) ?? {},
    content_triggers: (r.content_triggers as string[]) ?? [],
    llm_instructions: (r.llm_instructions as string) ?? "",
    review_state: ((r.review_state as RuleRow["review_state"]) ?? "active"),
    is_active: (r.is_active as boolean | undefined) ?? true,
    legal_status: (r.legal_status as string | null) ?? null,
    check_mode: (r.check_mode as RuleRow["check_mode"]) ?? null,
    evidence_policy_ar: (r.evidence_policy_ar as string | null) ?? null,
    applicability_ar: (r.applicability_ar as string | null) ?? null,
    possible_duplicate_of: (r.possible_duplicate_of as string | null) ?? null,
    rule_version: (r.rulebook_version_id as string | null) ?? null,
  };
}

/** A resumed run whose model step produced schema v1: keep its findings, typed like the v1 checks. */
function fromV1Output(findings: Finding[]): ModelOutputV2 | null {
  if (!findings.length) return null;
  return {
    schema_version: 2,
    classification: { is_advertisement: "unclear", language: "mixed", detected_product_type: null },
    signals: [],
    ocr: [],
    rule_results: [],
    findings: findings.map((f) => ({
      rule_code: f.rule_code,
      finding_type: legacyFindingType(f.rule_code),
      severity: f.severity,
      confidence: f.confidence,
      source: "llm" as const,
      evidence: { modality: f.evidence_type === "transcript" ? "speech" : f.evidence_type === "frame" ? "on_screen_text" : f.evidence_type === "caption" ? "caption" : "metadata", quote: f.evidence_text ?? "", t_start: f.t_start, t_end: f.t_end },
      explanation_ar: f.explanation_ar,
      explanation_en: f.explanation_en,
      suggested_fix_ar: f.fix_ar,
      suggested_fix_en: f.fix_en,
    })),
  };
}

/**
 * C2 provider transparency on the run (admins/diagnostics): which provider/model answered each attempt and whether a
 * fallback was used. Written on its own so a failure here never loses the run's other fields.
 */
async function saveProviderTrace(db: Db, runId: string, ledger: Ledger) {
  const { error } = await db.from("analysis_runs").update({ provider_trace: ledger.trace, fallback_used: ledger.fallback }).eq("id", runId);
  if (error) log("provider_trace_save_failed", { run_id: runId, error: error.message.slice(0, 200) });
}

/** Links new findings to the previous version's and resolves the ones that disappeared (§11). */
async function carryForwardFindings(db: Db, submissionId: string, previousId: string, runId: string, ids: string[], next: MergedFinding[]) {
  const { data: prevRun } = await db.from("analysis_runs").select("id").eq("submission_id", previousId).eq("status", "done")
    .order("started_at", { ascending: false }).limit(1).maybeSingle();
  if (!prevRun) return;
  const { data: prev } = await db.from("findings").select("id, rule_id, rule_code, finding_type, evidence_text, t_start, status").eq("run_id", prevRun.id);
  const res = matchCarryForward((prev ?? []) as PrevFinding[], next.map((f) => ({ rule_id: f.rule_id, rule_code: f.rule_code, finding_type: f.finding_type, quote: f.evidence.quote, t_start: f.evidence.t_start })));
  await Promise.all([
    ...res.carriedFrom.map((p, i) => (p ? db.from("findings").update({ carried_from_finding_id: p }).eq("id", ids[i]!) : null)).filter(Boolean),
    res.resolved.length
      ? db.from("findings").update({ status: "resolved", resolved_in_submission_id: submissionId }).in("id", res.resolved)
      : null,
  ]);
  log("carry_forward", { submission_id: submissionId, run_id: runId, carried: res.carriedFrom.filter(Boolean).length, resolved: res.resolved.length, reappeared_after_decision: res.previousDecisions.length });
}

/** `runRow`: the run row as just created or resumed. */
async function runPipeline(db: Db, sub: SubV2, runRow: Record<string, unknown>, engine: AnalysisEngine, ledger: Ledger) {
  const runId = runRow.id as string;
  const folder = `${sub.user_id}/${sub.id}`;
  const durations: Record<string, number> = {};
  const pipelineStart = Date.now();
  const timed = async <T>(name: string, fn: () => Promise<T>): Promise<T> => {
    const t0 = Date.now();
    try {
      return await fn();
    } finally {
      durations[name] = Date.now() - t0;
      log("step_done", { submission_id: sub.id, step: name, ms: durations[name] });
    }
  };

  const outputs: Record<string, unknown> = (runRow.step_outputs as Record<string, unknown>) ?? {};
  // Writes to the run row happen strictly in the order they were asked for, each with the values of that moment, so a
  // caller that has nothing to wait for can go on (the next stage never waits for bookkeeping).
  let lastWrite: Promise<unknown> = Promise.resolve();
  const saveRun = (patch: Record<string, unknown>): Promise<unknown> => {
    const body = JSON.parse(JSON.stringify(patch)) as Record<string, unknown>;
    lastWrite = lastWrite.then(async () => {
      const { error } = await db.from("analysis_runs").update(body).eq("id", runId);
      if (error) log("run_save_failed", { run_id: runId, error: error.message.slice(0, 200) });
    });
    return lastWrite;
  };
  // Provider attempts are accumulated across resumes, so cost and metering cover the whole job.
  ledger.restore(outputs.ledger as LedgerSnapshot | undefined);
  const keepLedger = () => { outputs.ledger = ledger.toJSON(); };

  // Everything the model needs besides the transcript (rules, context, frames) is prepared while transcription runs,
  // and so are the libraries the rule engine reads afterwards.
  const usesFrames = sub.kind !== "text";
  const prepared = timed("prepare", async () => {
    let rulesQuery = db.from("rules").select("*").eq("is_active", true).order("code");
    if (runRow.rulebook_version_id) rulesQuery = rulesQuery.eq("rulebook_version_id", runRow.rulebook_version_id);
    const loadFrames = async () => {
      if (!usesFrames) return { frames: [], signed: [] };
      const [frames, { count: frameRows }] = await Promise.all([
        sub.kind === "pdf" ? listPages(db, folder) : listFrames(db, folder),
        db.from("frames").select("id", { count: "exact", head: true }).eq("submission_id", sub.id),
      ]);
      const store = async () => {
        if (!frames.length || frameRows) return;
        await db.from("frames").insert(frames.map((f) => ({ submission_id: sub.id, t_seconds: f.t, image_path: f.path, ...(sub.kind === "pdf" ? { page_no: f.t } : {}) })));
      };
      const sign = async () => {
        if (!frames.length || outputs.llm_done) return [];
        const { data } = await db.storage.from("media").createSignedUrls(frames.map((f) => f.path), 900);
        const signed = (data ?? []) as { signedUrl?: string | null }[];
        engine.prefetchFrames?.(frames.map((f, i) => ({ t: f.t, url: signed[i]?.signedUrl ?? "" })).filter((f) => f.url));
        return signed;
      };
      const [signed] = await Promise.all([sign(), store()]);
      return { frames, signed };
    };
    const context = loadContext(db, sub);
    const [{ data: rulesData, error: rulesErr }, { data: sourceRows }, media, ctx, internal, library, hasOriginal] = await Promise.all([
      rulesQuery,
      db.from("regulatory_sources").select("id, status"),
      loadFrames(),
      context,
      // Phase 6.7: the organisation's approved internal-policy rules (INT-*), when the feature is on.
      context.then((c) => loadInternalRules(db, c.orgId)),
      context.then((c) => loadLibrary(db, c.orgId, sub.promotion_id ?? null)),
      sub.file_path && !(sub as SubV2 & { media_deleted_at?: string | null }).media_deleted_at ? originalStored(db, sub.file_path) : Promise.resolve(true),
    ]);
    if (rulesErr) throw rulesErr;
    const sources = new Map((sourceRows ?? []).map((s) => [s.id as string, s.status as string]));
    const ruleRows = ((rulesData ?? []) as Record<string, unknown>[]).map((r) => toRuleRow(r, sources));
    ruleRows.push(...internalRuleRows(internal));
    return { ruleRows, ctx, library, hasOriginal, ...media };
  });
  prepared.catch(() => {}); // awaited below; avoids an unhandled rejection while transcription runs

  // Tried again long after its creation without its original: no report can come of it, so nothing is paid for it.
  const { created_at, media_deleted_at } = sub as SubV2 & { created_at?: string; media_deleted_at?: string | null };
  if (!outputs.llm_done && sub.file_path && !media_deleted_at && Date.now() - new Date(created_at ?? 0).getTime() > UPLOAD_WINDOW_MS && !(await originalStored(db, sub.file_path)))
    throw new OriginalMissing("the original file was not uploaded");

  // ---- 1. Transcribe (VIDEO bug, 2026-11-29: _shared/pipeline/transcription.ts) --------------------------------
  let segments: TranscriptSegment[] = [];
  let asrSeconds = Number(outputs.asr_seconds ?? 0);
  let audioMode: AudioMode | null = (outputs.audio_mode as AudioMode | undefined) ?? null;
  let transcription = (outputs.transcription as Partial<TranscriptionOutcome> | undefined) ?? null;
  const [, { data: existing }] = await Promise.all([
    setProgress(db, sub, { status: "transcribing", current_step: "transcribe", progress: 10 }),
    sub.kind === "video" ? db.from("transcripts").select("segments, provider").eq("submission_id", sub.id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const stored = ((existing?.segments as TranscriptSegment[] | undefined) ?? []);
  if (stored.length) {
    // A real transcript of this version (an earlier run, a resume, or seeded demo data): reused, never re-billed.
    segments = stored;
    if (sub.kind === "video") {
      audioMode = "speech";
      if (!transcription?.status || !ASSESSED.has(transcription.status as TranscriptionStatus)) {
        const review = segments.some((s) => s.uncertain);
        transcription = { status: review ? "requires_review" : "completed", assessed: true, review, provider: (existing?.provider as string | null) ?? null, reason: "reused" };
      }
    }
  } else if (sub.kind === "video" && transcription?.status && transcription.status !== "transcribing" && outputs.transcription_done &&
    !(transcription.status === "not_performed_test_mode" && engine.name !== "test")) {
    // Resumed run whose transcription stage already finished (no transcript to reuse: a failure or «no speech»).
  } else if (sub.kind === "video") {
    // An empty stored row («no speech», or the old test engine's / skipped placeholders) is never reused: it may be
    // the very «no speech» this fix is about. The clip is transcribed again.
    outputs.transcription = { status: "transcribing" };
    void saveRun({ step_outputs: outputs });
    const outcome = await timed("transcribe", () => runTranscription({
      audioPath: sub.audio_path ?? null,
      filePath: sub.file_path ?? null,
      probe: (sub.audio_probe ?? null) as AudioProbe | null,
      duration: sub.duration_seconds ?? null,
      engine,
      ledger,
      download: async (path) => {
        // The original is only read when the browser's track is unusable; it may still be on its way.
        if (path === sub.file_path) {
          await assertOwner(db, sub);
          keepLedger();
          void saveRun({ step_outputs: { ...outputs, transcription: { status: "transcribing" } } });
          await waitForOriginal(db, sub, path);
        }
        const { data, error } = await db.storage.from("media").download(path);
        if (error) log("media_download_failed", { submission_id: sub.id, path_kind: path.endsWith("audio.wav") ? "client_wav" : "original", error: error.message.slice(0, 120) });
        return data ?? null;
      },
      log: (event, data) => log(event, { submission_id: sub.id, ...data }),
      reuse: (hash) => reusableTranscript(db, sub, hash, primaryModel(env)?.model ?? null),
    }));
    await assertOwner(db, sub);
    outputs.transcription_version = TRANSCRIPTION_VERSION;
    segments = outcome.segments;
    audioMode = outcome.audioMode;
    asrSeconds = outcome.seconds;
    // The segments live in the transcripts row; the run keeps the state, evidence and provider answers only.
    const { store, segments: _segments, ...summary } = outcome;
    transcription = summary;
    if (store) {
      // C2: the transcriber's review flag and how many kept segments it was unsure of travel with the transcript.
      const { error } = await db.from("transcripts").upsert({
        submission_id: sub.id, full_text: segments.map((r) => r.text).join(" "), segments, language: "ar",
        provider: outcome.provider ? `${outcome.provider}:${outcome.model}` : `server:${outcome.status}`,
        requires_human_review: outcome.review, uncertain_segments: segments.filter((r) => r.uncertain).length,
      });
      if (error) {
        // Not persisted = not established: the report must not show a transcript the database does not hold.
        log("transcript_persist_failed", { submission_id: sub.id, error: error.message.slice(0, 200) });
        transcription = { ...summary, status: "provider_failed", assessed: false, reason: "persistence_failed" };
        segments = [];
        audioMode = null;
      }
    } else if (existing) {
      // A stale empty row (e.g. the old test engine's «no speech») must not outlive a run that could not assess speech.
      await db.from("transcripts").delete().eq("submission_id", sub.id);
    }
    if (outcome.provider) void saveRun({ asr_model: outcome.model, asr_provider: outcome.provider });
    outputs.asr_dropped = outcome.dropped.slice(0, 20);
    if (outcome.model) outputs.asr_model = outcome.model;
    log("transcription_done", { submission_id: sub.id, status: transcription.status, source: outcome.source, segments: segments.length, provider: outcome.provider, answers: outcome.answers.length, evidence: outcome.evidence });
  }
  if (sub.kind === "video") {
    outputs.transcription = transcription;
    outputs.transcription_done = true;
    outputs.speech_review = Boolean(transcription?.review);
    // Kept for older readers (coverage chip, admin views): true whenever the spoken content was not established.
    outputs.transcription_failed = !transcription?.assessed;
    outputs.asr_seconds = asrSeconds;
    outputs.audio_mode = audioMode;
    keepLedger();
    void saveRun({ audio_mode: audioMode, step_outputs: outputs });
  }
  (sub as SubmissionData).audio_mode = audioMode;
  // Uncertain speech (flagged by the transcriber or low segment confidence) is never confirmed evidence.
  const speechNeedsReview = outputs.speech_review === true || segments.some((s) => s.uncertain);

  // ---- 2. Frames + vision/reasoning model (v2: context + applicable rules only) -------------
  // A cancellation during transcription stops here, before the analysis request is sent.
  const [, { ruleRows, ctx, frames, signed, library, hasOriginal }] = await Promise.all([
    setProgress(db, sub, { status: "analyzing", current_step: "llm", progress: 40 }),
    prepared,
  ]);
  const selection = selectRules(ctx, ruleRows);

  let modelOutput: ModelOutputV2 | null = null;
  let modelStatus: "ok" | "invalid" | "failed" = "ok";
  let onScreen: OnScreenText[] = [];
  let framesAnalyzed = 0;
  let batchesFailed = Number(outputs.batches_failed ?? 0);
  let frameTimes = (outputs.frame_times as number[] | undefined) ?? [];
  if (outputs.llm_done) {
    // Resumed run: reuse the stored model output (v2), or map a v1 output from an older run (§7.7).
    modelOutput = (outputs.llm_v2 as ModelOutputV2 | undefined) ?? fromV1Output((outputs.llm_findings as Finding[]) ?? []);
    modelStatus = (outputs.llm_status as typeof modelStatus | undefined) ?? (modelOutput ? "ok" : "invalid");
    onScreen = (runRow.on_screen_text as OnScreenText[]) ?? [];
    framesAnalyzed = Number(runRow.frames_count ?? 0);
  } else {
    const frameInputs = frames
      .map((f, i) => ({ t: f.t, url: signed[i]?.signedUrl ?? "" }))
      .filter((f) => f.url);
    if (!frameInputs.length && sub.kind !== "text") {
      // Media already deleted (re-run): reuse on-screen text read in the previous run.
      const { data: prev } = await db.from("analysis_runs").select("on_screen_text").eq("submission_id", sub.id).neq("id", runId).order("started_at", { ascending: false }).limit(1).maybeSingle();
      onScreen = ((prev?.on_screen_text as OnScreenText[]) ?? []);
    }
    const analysis = await timed("llm", () =>
      engine.analyzeV2({ submission: sub, ctx, segments, rules: selection.applicable, frames: frameInputs, duration: sub.duration_seconds ?? null }, ledger),
    );
    modelOutput = analysis.output;
    batchesFailed = analysis.batchesFailed;
    modelStatus = !analysis.output ? "invalid" : "ok";
    framesAnalyzed = analysis.framesAnalyzed ?? (analysis.batchesFailed ? 0 : frameInputs.length);
    frameTimes = analysis.frameTimes ?? [];
    if (analysis.output) onScreen = [...onScreen, ...ocrToOnScreen(analysis.output.ocr)];
    outputs.llm_done = true;
    outputs.llm_v2 = modelOutput;
    outputs.llm_status = modelStatus;
    outputs.batches_failed = batchesFailed;
    outputs.batch_failures = analysis.failures ?? [];
    outputs.frame_times = frameTimes;
    outputs.llm_attempts = analysis.attempts;
    keepLedger();
    await assertOwner(db, sub);
    const saved = saveRun({
      llm_model: analysis.model,
      llm_provider: analysis.provider,
      raw_llm_output: analysis.raw,
      token_usage: analysis.usage,
      on_screen_text: onScreen,
      frames_count: framesAnalyzed,
      step_outputs: outputs,
      context_snapshot: ctx,
    });
    // On-screen text on the nearest frame rows (report + audits): all at once, alongside the run save.
    await timed("ocr_store", () =>
      Promise.all([
        saved,
        ...onScreen.map((o) => db.from("frames").update({ ocr_text: o.text }).eq("submission_id", sub.id).gte("t_seconds", o.t - 0.5).lte("t_seconds", o.t + 0.5)),
      ]),
    );
  }
  const llmFindings = modelOutput?.findings ?? [];

  // PDF: text layer per page, else the model's OCR of that page, else unreadable (coverage, case 10).
  const pdfLayer = sub.kind === "pdf" ? await loadPdfText(db, folder) : [];
  const pdfPageTexts: { page: number; text: string }[] = [];
  // Pages read only by the model (no text layer) are the model's own OCR, not independent text: grounding treats a
  // quote found only there as a model reading of that page (model_visual), never as a verified quote.
  const pdfOcrPages: OnScreenText[] = [];
  const pdfStats = { total: frames.length, textLayer: 0, ocrOnly: 0, unreadable: 0 };
  if (sub.kind === "pdf") {
    const pageTexts: PromiseLike<unknown>[] = [];
    for (const f of frames) {
      const layer = pdfLayer.find((p) => p.page === f.t)?.text.trim() ?? "";
      const ocr = (modelOutput?.ocr ?? []).filter((o) => o.page === f.t || o.t === f.t).map((o) => o.text).join("\n").trim();
      if (layer) pdfStats.textLayer++;
      else if (ocr) pdfStats.ocrOnly++;
      else pdfStats.unreadable++;
      if (layer) pdfPageTexts.push({ page: f.t, text: layer });
      else if (ocr) pdfOcrPages.push({ t: f.t, text: ocr });
      pageTexts.push(db.from("frames").update({ ocr_text: layer || ocr || null, text_source: layer ? "text_layer" : ocr ? "model_ocr" : null })
        .eq("submission_id", sub.id).eq("page_no", f.t).then((r) => r));
    }
    await Promise.all(pageTexts);
  }

  // ---- 3. Rule engine v2: checks, product facts, merge, rule checks, coverage ---------------
  const det = runDeterministicChecks(sub, segments, onScreen, { audioMode });
  const result = await timed("deterministic", async () =>
    evaluate({
      ctx,
      rules: ruleRows,
      texts: extractTexts(sub, segments, sub.kind === "pdf" ? pdfOcrPages : onScreen, pdfPageTexts),
      legacy: { submission: sub, segments, onScreen, audioMode },
      model: modelOutput,
      modelStatus,
      library,
      media: {
        transcriptionFailed: Boolean(outputs.transcription_failed),
        framesTotal: sub.kind === "text" ? 0 : frames.length,
        framesAnalyzed,
        batchesFailed,
        ...(sub.kind === "pdf" ? { pdf: pdfStats } : {}),
        speechNeedsReview,
        duration: sub.duration_seconds ?? null,
        frameTimes,
      },
    }),
  );
  const merged = { mergedFindings: result.findings, overallStatus: result.overallStatus, dropped: result.dropped };
  if (merged.dropped.unknownRule.length) log("dropped_unknown_rules", { submission_id: sub.id, codes: merged.dropped.unknownRule });

  // ---- 4. Persist ------------------------------------------------------------------------
  const [, { data: frameIndex }] = await timed("progress_95", () =>
    Promise.all([
      setProgress(db, sub, { current_step: "merge", progress: 95 }),
      db.from("frames").select("id, t_seconds").eq("submission_id", sub.id),
    ]),
  );
  const nearestFrame = (t: number | null | undefined) => {
    if (t == null || !frameIndex?.length) return null;
    return frameIndex.reduce((a, b) => (Math.abs(Number(b.t_seconds) - t) < Math.abs(Number(a.t_seconds) - t) ? b : a)).id;
  };
  const evidenceTypeOf = (m: string) => (m === "speech" ? "transcript" : m === "on_screen_text" || m === "visual" ? "frame" : m === "caption" ? "caption" : "metadata");
  const frameOf = (f: MergedFinding) => (evidenceTypeOf(f.evidence.modality) === "frame" ? nearestFrame(f.evidence.t_start) : null);

  const evidenceIds = [...new Set(merged.mergedFindings.map(frameOf).filter((x): x is string => Boolean(x)))];
  // Blur runs alongside the findings writes; it finishes before "done" so thumbnails are never missing or unblurred.
  const blurred = timed("blur", () => blurEvidenceFrames(db, folder, evidenceIds));
  blurred.catch(() => {}); // awaited below, unless the check stops to wait for its original
  // Every provider attempt of the job (transcription, batches, failed attempts, fallbacks, earlier resumes). A model
  // without a verified price (cost.ts, no PRICE_* override) makes the cost null — never $0.
  const cost = ledger.cost(env);
  if (cost === null) outputs.cost_unknown = { models: [...new Set(ledger.trace.filter((t) => t.ok).map((t) => t.model))] };
  keepLedger();

  // The browser may start the analysis while the original file is still uploading (the model inputs were there). The
  // report is only published with its original, and until then no finding of it exists anywhere.
  if (!hasOriginal) await timed("original_wait", async () => {
    void saveRun({ step_outputs: outputs, cost_usd: cost === null ? null : Number(cost.toFixed(5)) });
    if (!(await waitForOriginal(db, sub, sub.file_path!))) throw new OriginalMissing("the original file was not uploaded");
  });

  // Rows of an earlier attempt at this run, if any.
  await timed("findings_delete", async () => {
    await db.from("rule_checks").delete().eq("run_id", runId);
    await db.from("findings").delete().eq("run_id", runId);
  });
  let insertedIds: string[] = [];
  if (merged.mergedFindings.length) await timed("findings_insert", async () => {
    const { data, error } = await db.from("findings").insert(
      merged.mergedFindings.map((f) => ({
        run_id: runId,
        submission_id: sub.id,
        rule_code: f.rule_code,
        rule_id: rulebookId(f.rule_id),
        finding_type: f.finding_type,
        severity: f.severity,
        t_start: f.evidence.t_start,
        t_end: f.evidence.t_end,
        evidence_type: evidenceTypeOf(f.evidence.modality),
        evidence_text: f.evidence.quote || null,
        evidence_frame_id: frameOf(f),
        location: { modality: f.evidence.modality, t_start: f.evidence.t_start, t_end: f.evidence.t_end, frame_ref: f.evidence.frame_ref ?? null, page: f.evidence.page ?? null },
        explanation_ar: f.explanation_ar,
        explanation_en: f.explanation_en,
        missing_information_ar: f.missing_information_ar ?? null,
        fix_ar: f.suggested_fix_ar,
        fix_en: f.suggested_fix_en ?? null,
        confidence: f.confidence,
        source: f.source === "llm" ? "llm" : "deterministic",
        citation: f.citation,
        rule_draft: f.rule_draft,
        evidence_status: f.evidence_status,
        advisory: f.advisory,
      })),
    ).select("id");
    if (error) throw error;
    insertedIds = (data ?? []).map((r) => r.id as string);
  });
  await timed("rule_checks", async () => {
    const realRule = (id: string) => /^[0-9a-f-]{36}$/i.test(id);
    const rows = result.ruleChecks.filter((c) => realRule(c.rule_id)).map((c) => ({
      run_id: runId,
      submission_id: sub.id,
      rule_id: c.rule_id,
      outcome: c.outcome,
      reason_code: c.reason,
      finding_ids: c.finding_indexes.map((i) => insertedIds[i]).filter(Boolean),
    }));
    if (rows.length) {
      const { error } = await db.from("rule_checks").insert(rows);
      if (error) throw error;
    }
    await saveRun({ coverage: result.coverage, context_snapshot: ctx });
  });

  const [unblurred] = await Promise.all([
    blurred,
    timed("compliance_log", async () => await db.from("compliance_logs").upsert({ submission_id: sub.id, content_hash: sub.sha256 ?? "", generated_at: new Date().toISOString() })),
  ]);
  if (unblurred.length) await db.from("findings").update({ evidence_frame_id: null }).eq("run_id", runId).in("evidence_frame_id", unblurred);
  // Carry-forward against the previous version (Phase 4 compare view reads it). After the wait: a version
  // without a report must not resolve anything.
  if (sub.parent_id && insertedIds.length) await timed("carry_forward", () => carryForwardFindings(db, sub.id, sub.parent_id!, runId, insertedIds, merged.mergedFindings));

  // The run is complete before the submission says so: a report opened on «done» is never missing its run.
  await timed("save_run", () => saveRun({
    status: "done",
    finished_at: new Date().toISOString(),
    durations_ms: { ...(runRow.durations_ms as object), ...durations },
    cost_usd: cost === null ? null : Number(cost.toFixed(5)),
    step_outputs: {
      ...outputs,
      deterministic_count: det.findings.length,
      llm_count: llmFindings.length,
      merged_count: merged.mergedFindings.length,
      dropped: merged.dropped,
      promotional: det.promotional,
      discount_codes: det.discountCodes,
      authorities: authorityCoverage(ctx, ruleRows, result, Boolean((sub as SubV2 & { ai_used?: boolean | null }).ai_used)),
    },
  }));
  await timed("set_done", () => setProgress(db, sub, {
    status: "done",
    progress: 100,
    current_step: "done",
    overall_status: merged.overallStatus,
    analyzed_at: new Date().toISOString(),
    error_message: null,
  }));
  durations.total = Date.now() - pipelineStart;
  // After "done" (the report is already visible): seal the log and notify in parallel.
  await Promise.all([
    timed("seal", async () => await db.rpc("seal_compliance_log", { _sid: sub.id })),
    timed("notify", () => notifyUser(db, sub, true, merged.overallStatus)),
    timed("review_event", () => analysisEvent(db, sub, "analysis_done", { overall_status: merged.overallStatus, coverage: result.coverage.status })),
  ]);
  // Post-done timings (saveRun already happened) are appended so the tail is fully measured.
  await saveRun({ durations_ms: { ...(runRow.durations_ms as object), ...durations } });
  await saveProviderTrace(db, runId, ledger);
  log("pipeline_done", { submission_id: sub.id, status: merged.overallStatus, findings: merged.mergedFindings.length, cost_usd: cost, durations });
}

/**
 * «جرّب القاعدة» (Phase 8.6): run one company rule (draft or active) on an already-analysed submission of the same
 * organisation, without saving anything. Text only — the stored transcript, caption and the last run's on-screen
 * text — so no frames are re-sent (token cost). Only members who may manage company rules can call it.
 */
async function tryRule(db: SupabaseClient, userId: string, input: Record<string, unknown>): Promise<Response> {
  const ruleId = typeof input.rule_id === "string" ? input.rule_id : null;
  const submissionId = typeof input.submission_id === "string" ? input.submission_id : null;
  if (!ruleId || !submissionId) return json({ error: "rule_id and submission_id are required" }, 400);
  const { data: rule } = await db.from("internal_rules").select("id, org_id, code, title_ar, instruction_ar, severity, status, version").eq("id", ruleId).maybeSingle();
  if (!rule) return json({ error: "not found" }, 404);
  const { data: member } = await db.from("org_members").select("role").eq("org_id", rule.org_id).eq("user_id", userId).eq("access_status", "active").maybeSingle();
  const { data: cell } = member ? await db.rpc("org_role_can", { _role: member.role, _action: "manage_company_rules" }) : { data: "no" };
  if (cell !== "yes") return json({ error: "forbidden" }, 403);
  const { data: sub } = await db.from("submissions").select("*").eq("id", submissionId).maybeSingle();
  if (!sub || sub.is_demo || sub.status !== "done") return json({ error: "not found" }, 404);
  const { data: promo } = sub.promotion_id ? await db.from("promotions").select("org_id").eq("id", sub.promotion_id).maybeSingle() : { data: null };
  if (((promo?.org_id as string | null) ?? sub.org_id) !== rule.org_id) return json({ error: "not found" }, 404);
  const engine = analysisEngine(env);
  if (!engine) return json({ status: "unavailable", reason: "no_model_key" }, 200);
  // Each test is a one-off model call (no job ref), so every call counts against the organisation's allowance.
  const reserved = await reserve(db, env, { capability: "rule_test", user: userId, org: rule.org_id as string, ref: null });
  // 200 like the other try-rule outcomes: the page reads `error` from the body (code:quota_exceeded, …).
  if (!reserved.ok) return json({ status: "failed", error: reserved.code }, 200);
  const ledger = new Ledger();

  const [ctx, transcript, lastRun] = await Promise.all([
    loadContext(db, sub),
    db.from("transcripts").select("segments").eq("submission_id", sub.id).maybeSingle(),
    db.from("analysis_runs").select("on_screen_text").eq("submission_id", sub.id).eq("status", "done").order("started_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const segments: TranscriptSegment[] = [
    ...(((transcript.data?.segments as TranscriptSegment[]) ?? [])),
    ...(((lastRun.data?.on_screen_text as OnScreenText[]) ?? []).map((o) => ({ start: o.t, end: o.t, text: `[نص على الشاشة] ${o.text}` }))),
  ];
  const rules = internalRuleRows([{ ...(rule as InternalRule), status: "active" }]);
  try {
    const res = await engine.analyzeV2({ submission: sub, ctx, segments, rules, frames: [], duration: sub.duration_seconds ?? null }, ledger);
    const out = res.output;
    await settle(db, env, reserved.reservation, { status: out ? "succeeded" : "failed", ledger, failure: out ? null : "invalid_output" });
    log("try_rule", { rule_id: rule.id, submission_id: sub.id, ok: Boolean(out), tokens: res.usage, provider: res.provider, fallback: res.fallback });
    if (!out) return json({ status: "unable_to_verify" }, 200);
    return json({
      status: "done",
      result: out.rule_results.find((r) => r.rule_code === rule.code) ?? null,
      findings: out.findings.filter((f) => f.rule_code === rule.code),
    }, 200);
  } catch (e) {
    await settle(db, env, reserved.reservation, { status: "failed", ledger, failure: e instanceof ProviderError ? e.info?.code ?? null : "unexpected" });
    log("try_rule_failed", { rule_id: rule.id, error: (e as Error).message.slice(0, 300) });
    return json({ status: "failed", error: errorMessageFor(e) }, 200);
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);

  const db = serviceClient();

  // --- Auth: verify the JWT and resolve the user (the gateway also verifies the signature).
  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "missing authorization" }, 401);
  const session = db.auth.getUser(token);
  session.catch(() => {});
  const body = await req.json().catch(() => ({}));
  // Looked up beside the session check (one round trip instead of two); nothing is used or answered before it passes.
  const wanted = typeof body?.submission_id === "string" ? body.submission_id : null;
  const [{ data: auth, error: authErr }, lookup] = await Promise.all([
    session,
    wanted ? db.from("submissions").select("*").eq("id", wanted).maybeSingle() : Promise.resolve(null),
  ]);
  if (authErr || !auth.user) return json({ error: "invalid session" }, 401);
  const userId = auth.user.id;

  if (body && typeof body.try_rule === "object") return await tryRule(db, userId, body.try_rule);
  if (!wanted || !lookup) return json({ error: "submission_id is required" }, 400);

  const { data: sub, error: subErr } = lookup;
  if (subErr) return json({ error: "lookup failed" }, 500);
  if (!sub || sub.user_id !== userId || sub.is_demo) return json({ error: "not found" }, 404);
  if (sub.status === "done") return json({ status: "done" }, 200);
  if (sub.status === "failed" && sub.error_message === CANCELLED) return json({ status: "cancelled" }, 409);
  const failSubmission = (code: string) => db.from("submissions").update({ status: "failed", error_message: code }).eq("id", sub.id).neq("status", "done");

  // C5: the service role bypasses storage RLS, so a submission may only point at its own folder. Checked before any
  // download (and before metering): a foreign path fails the version with a clear code.
  if (!mediaPathsValid(sub)) {
    log("media_path_rejected", { submission_id: sub.id, user_id: userId });
    await failSubmission(MEDIA_PATH_ERROR);
    return json({ status: "failed", error: MEDIA_PATH_ERROR }, 400);
  }

  // D207: without a configured provider there is nothing to run — fail at once with a clear code instead of leaving
  // the version queued until the 10-minute watchdog («stuck_timeout»). No provider request is made.
  const engine = analysisEngine(env);
  if (!engine) {
    await failSubmission("code:provider_not_configured");
    return json({ status: "failed", error: "code:provider_not_configured" }, 503);
  }

  // Another worker is active if the heartbeat is fresh (idempotent re-invocation). Cheap pre-check only: the atomic
  // claim below is what actually prevents two workers.
  const alive = sub.heartbeat_at && Date.now() - new Date(sub.heartbeat_at).getTime() < STALE_HEARTBEAT_MS;
  if (alive && !["queued", "failed"].includes(sub.status)) return json({ status: "running" }, 202);

  // C1: one reservation per submission (ref = submission id). A resume or a browser retry reuses it, so it is
  // counted once, and it goes through the same plan, demo and hourly limits as a new analysis.
  const reserved = await reserve(db, env, { capability: "analysis", user: userId, org: sub.org_id ?? null, ref: sub.id });
  if (!reserved.ok) {
    log("analysis_refused", { submission_id: sub.id, reason: reserved.reason });
    await failSubmission(reserved.code);
    return json({ status: "failed", error: reserved.code }, reserved.status);
  }

  // Atomic claim (no duplicate provider calls): two invocations that both read a queued/failed/stale submission (a
  // double click, two tabs, a browser resume racing a retry) cannot both start a worker. The conditional UPDATE lets
  // exactly one of them move the submission to «transcribing» with a fresh heartbeat; the other sees no row and
  // answers «running». The winner shares the same reservation (ref = submission id), so nothing is charged twice.
  const staleBefore = new Date(Date.now() - STALE_HEARTBEAT_MS).toISOString();
  const { data: claimed, error: claimErr } = await db.from("submissions")
    .update({ status: "transcribing", error_message: null, attempts: (sub.attempts ?? 0) + 1, heartbeat_at: new Date().toISOString() })
    .eq("id", sub.id)
    .eq("attempts", sub.attempts ?? 0)
    .neq("status", "done")
    .or(`status.in.(queued,failed),heartbeat_at.is.null,heartbeat_at.lt."${staleBefore}"`)
    .select("id")
    .maybeSingle();
  if (claimErr) return json({ error: "lookup failed" }, 500);
  if (!claimed) return json({ status: "running" }, 202);
  // From here on this worker is attempt n; every write to the submission checks that it still is.
  sub.attempts = (sub.attempts ?? 0) + 1;

  const [{ data: version }, latestRun] = await Promise.all([
    db.from("rulebook_versions").select("id, version_label").eq("is_active", true).limit(1).maybeSingle(),
    db.from("analysis_runs").select("id, status").eq("submission_id", sub.id).order("started_at", { ascending: false }).limit(1).maybeSingle(),
  ]);

  // --- Run row: reuse the latest unfinished run so steps resume.
  const testMode = testProviderMode(env);
  const primary = primaryModel(env);
  let run: Record<string, unknown> | null = latestRun.data;
  const fresh = !run || run.status === "done";
  if (!run || fresh) {
    const created = await db
      .from("analysis_runs")
      .insert({
        submission_id: sub.id,
        rulebook_version_id: version?.id ?? null,
        rulebook_version: version?.version_label ?? null,
        // Expected models; the step that runs records the provider and model that actually answered.
        llm_model: testMode ? TEST_MODEL : primary?.model ?? null,
        llm_provider: testMode ? "test" : primary?.provider ?? null,
        asr_model: sub.kind === "video" ? (testMode ? TEST_MODEL : primary?.model ?? null) : null,
        asr_provider: sub.kind === "video" ? (testMode ? "test" : primary?.provider ?? null) : null,
        prompt_version: promptVersion(analysisProfile(env)),
      })
      .select("*")
      .single();
    if (created.error) {
      await settle(db, env, reserved.reservation, { status: "failed", failure: "run_create_failed" });
      await failSubmission("code:pipeline_unexpected");
      return json({ error: "could not create run" }, 500);
    }
    run = created.data;
  } else {
    const resumed = await db.from("analysis_runs").update({ status: "running", error: null }).eq("id", run.id).select("*").single();
    if (resumed.error) {
      await settle(db, env, reserved.reservation, { status: "failed", failure: "run_resume_failed" });
      await failSubmission("code:pipeline_unexpected");
      return json({ error: "could not resume run" }, 500);
    }
    run = resumed.data as Record<string, unknown>;
  }
  const runRow = run!;
  const runId = runRow.id as string;

  log("pipeline_start", { submission_id: sub.id, user_id: userId, run_id: runId, attempt: sub.attempts, kind: sub.kind, reused_reservation: reserved.reservation.reused });

  const ledger = new Ledger();
  // Keep the heartbeat fresh while a long provider call runs (transcription and analysis can each take minutes), so a
  // re-invocation never mistakes this live worker for a dead one and starts a second, duplicate set of provider calls.
  const beat = setInterval(() => {
    db.from("submissions").update({ heartbeat_at: new Date().toISOString() }).eq("id", sub.id).eq("attempts", sub.attempts).in("status", ["transcribing", "analyzing"])
      .then(({ error }) => { if (error) log("heartbeat_failed", { submission_id: sub.id, error: error.message.slice(0, 200) }); });
  }, HEARTBEAT_EVERY_MS);
  const work = runPipeline(db, sub, runRow, engine, ledger).finally(() => clearInterval(beat)).then(
    () => settle(db, env, reserved.reservation, { status: "succeeded", ledger }),
    async (e) => {
      if (e instanceof Superseded || e instanceof OriginalPending) {
        // Not an outcome: the allowance stays reserved for the worker that finishes this check. What was already spent is
        // noted on it, for the case that nobody ever does.
        if (e instanceof OriginalPending) await noteSpending(db, env, reserved.reservation, ledger);
        log(e instanceof Superseded ? "pipeline_superseded" : "pipeline_waits_for_original", { submission_id: sub.id, attempt: sub.attempts });
        return;
      }
      const closeCancelled = async () => {
        await settle(db, env, reserved.reservation, { status: "failed", ledger, failure: "cancelled" });
        await saveProviderTrace(db, runId, ledger);
        await db.from("analysis_runs").update({ status: "failed", error: CANCELLED, finished_at: new Date().toISOString() }).eq("id", runId);
        log("pipeline_cancelled", { submission_id: sub.id });
      };
      if (e instanceof Cancelled) return await closeCancelled();
      const message = errorMessageFor(e);
      log("pipeline_failed", {
        submission_id: sub.id,
        error: (e as Error)?.message?.slice(0, 500),
        provider_status: e instanceof ProviderError ? (e.info?.status ?? e.status ?? null) : null,
        provider_code: e instanceof ProviderError ? (e.info?.code ?? null) : null,
        provider_type: e instanceof ProviderError ? (e.info?.type ?? null) : null,
        provider_request_id: e instanceof ProviderError ? (e.info?.requestId ?? null) : null,
        attempts: ledger.attempts,
      });
      // Only the worker that owns the check may fail it, never a finished or cancelled one, and nobody is told otherwise.
      const { data: failedNow, error: failErr } = await db.from("submissions").update({ status: "failed", error_message: message }).eq("id", sub.id).eq("attempts", sub.attempts)
        .neq("status", "done").or(`error_message.is.null,error_message.neq.${CANCELLED}`).select("id").maybeSingle();
      if (!failErr && !failedNow) {
        const { data: now } = await db.from("submissions").select("attempts, status").eq("id", sub.id).maybeSingle();
        if (now?.attempts !== sub.attempts) return; // its successor closes the run
        return now?.status === "done" ? await settle(db, env, reserved.reservation, { status: "succeeded", ledger }) : await closeCancelled();
      }
      await settle(db, env, reserved.reservation, { status: "failed", ledger, failure: e instanceof ProviderError ? e.info?.code ?? "provider" : "pipeline" });
      await saveProviderTrace(db, runId, ledger);
      await db.from("analysis_runs").update({ status: "failed", error: (e as Error)?.message?.slice(0, 1000) ?? "unknown" }).eq("id", runId);
      await notifyUser(db, sub, false, null);
      await analysisEvent(db, sub, "analysis_failed", { error: message });
    },
  );

  if (typeof EdgeRuntime !== "undefined") {
    EdgeRuntime.waitUntil(work);
    return json({ status: "accepted", run_id: runId }, 202);
  }
  await work;
  return json({ status: "finished", run_id: runId }, 200);
});
