// Data access for SALEEM. All reads go through RLS with the user's session; nothing here
// falls back to fixtures — demo content comes from `is_demo` rows in the database.
import type { Database, Json } from "@/types/supabase";
import { supabase, IS_DEMO_MODE } from "@/lib/supabase";

type Tables = Database["public"]["Tables"];
export type Submission = Tables["submissions"]["Row"];
export type Finding = Tables["findings"]["Row"];
export type Rule = Tables["rules"]["Row"];
export type RulebookVersion = Tables["rulebook_versions"]["Row"];
export type Transcript = Tables["transcripts"]["Row"];
export type AnalysisRun = Tables["analysis_runs"]["Row"];
export type ComplianceLog = Tables["compliance_logs"]["Row"];
export type Platform = Database["public"]["Enums"]["platform"];
export type ProductCategory = Database["public"]["Enums"]["product_category"];
export type SubmissionKind = Database["public"]["Enums"]["submission_kind"];
export type OverallStatus = Database["public"]["Enums"]["overall_status"];

export const PLATFORMS: Platform[] = ["snapchat", "tiktok", "instagram", "x", "youtube"];
export const CATEGORIES: ProductCategory[] = [
  "food",
  "health",
  "beauty",
  "finance",
  "real_estate",
  "other",
];

export interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
}

import { ApiError } from "./errors";
export { ApiError };

function fail(error: { message: string; code?: string } | null, fallback = "unknown"): never {
  const msg = error?.message ?? fallback;
  if (/fetch|network/i.test(msg))
    throw ApiError.from({ message: msg, code: error?.code }, "network");
  throw ApiError.from({ message: msg, code: error?.code });
}

// ---------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------
/**
 * The active rulebook version and its rules, straight from the database (RLS: public read). Errors are thrown and an
 * empty result stays empty: there is no fallback catalogue, so no screen shows rules the engine does not have.
 */
// PERF REG-1: the rulebook UI and reports never read source_verification_notes, source_evidence, change_reason,
// csv_activation_status, possible_duplicate_of, deterministic_check or llm_instructions (the admin editor has its own
// query, fetchAllVersions). Leaving them out cuts the payload by about a third. Those fields are absent at run time.
const RULE_COLUMNS =
  "id,code,rulebook_version_id,category,title_ar,title_en,description_ar,description_en,source_name,source_url,source_date,check_type,default_severity,applies_to_categories,is_active,legal_status,source_verified,source_name_en,pack,regulatory_source_id,article_ref,additional_citations,official_text_ar,summary_ar,summary_en,applicability,content_triggers,check_kind,finding_type_on_fail,review_state,legal_reviewed_by,legal_reviewed_at,supersedes_rule_id,check_mode,evidence_policy_ar,applicability_ar,citation_scope,source_original_url,source_verified_url,source_title,source_document_page,source_verification,source_link_status,source_verified_at,source_effective_date,source_version,source_advisory_candidate";

export async function fetchRulebook(): Promise<{ version: RulebookVersion | null; rules: Rule[] }> {
  // PERF: the active version and its rules are read in parallel (one round trip instead of two): the rules query
  // filters on the active version through the embedded relation, then is narrowed to the version read alongside.
  const [vRes, rRes] = await Promise.all([
    supabase.from("rulebook_versions").select("*").eq("is_active", true).limit(1),
    supabase
      .from("rules")
      .select(`${RULE_COLUMNS}, rulebook_versions!inner(is_active)`)
      .eq("rulebook_versions.is_active", true)
      .order("code"),
  ]);
  if (vRes.error) fail(vRes.error);
  const version = vRes.data?.[0] ?? null;
  // Only the active release's rules: an archived version keeps its rows (same codes) for history
  // (from PR #1, ahmad daghra). Without an active release every rule is listed, as before.
  if (!version) {
    const { data: rules, error: rErr } = await supabase
      .from("rules")
      .select(RULE_COLUMNS)
      .order("code");
    if (rErr) fail(rErr);
    return { version, rules: (rules ?? []) as unknown as Rule[] };
  }
  if (rRes.error) fail(rRes.error);
  const rules = (rRes.data ?? [])
    .filter((r) => r.rulebook_version_id === version.id)
    .map((r) => {
      const row: Partial<typeof r> = { ...r };
      delete row.rulebook_versions;
      return row as unknown as Rule;
    });
  return { version, rules };
}

// ---------------------------------------------------------------------------
// Dashboard list
// ---------------------------------------------------------------------------
export type DashboardFilter = "all" | "needs_fixes" | "review" | "ready" | "processing" | "failed";

export interface SubmissionListParams {
  userId: string | null;
  /** D241: the active workspace — an organisation id, or null for the personal workspace (undefined: no filter). */
  orgId?: string | null;
  filter: DashboardFilter;
  search: string;
  page: number;
  pageSize: number;
}

export interface SubmissionListItem extends Submission {
  thumbnailUrl: string | null;
}

export async function fetchSubmissions(
  p: SubmissionListParams,
): Promise<{ items: SubmissionListItem[]; total: number }> {
  let q = supabase.from("submissions").select("*", { count: "exact" });
  if (p.userId && IS_DEMO_MODE) q = q.or(`user_id.eq.${p.userId},is_demo.eq.true`);
  else if (p.userId) q = q.eq("user_id", p.userId);
  else q = q.eq("is_demo", true);
  if (p.orgId) q = q.eq("org_id", p.orgId);
  else if (p.orgId === null) q = q.is("org_id", null);

  if (p.filter === "processing")
    q = q.in("status", ["queued", "extracting", "transcribing", "analyzing"]);
  else if (p.filter === "failed") q = q.eq("status", "failed");
  else if (p.filter !== "all") q = q.eq("overall_status", p.filter).eq("status", "done");

  const term = p.search.trim().replace(/[%,()]/g, " ");
  if (term) q = q.or(`title.ilike.%${term}%,caption.ilike.%${term}%`);

  const from = (p.page - 1) * p.pageSize;
  const { data, error, count } = await q
    .order("created_at", { ascending: false })
    .range(from, from + p.pageSize - 1);
  if (error) fail(error);

  const rows = data ?? [];
  const paths = rows.map((r) => r.thumbnail_path).filter((x): x is string => Boolean(x));
  const urls = new Map<string, string>();
  if (paths.length) {
    const { data: signed } = await supabase.storage.from("media").createSignedUrls(paths, 3600);
    for (const s of signed ?? []) if (s.path && s.signedUrl) urls.set(s.path, s.signedUrl);
  }
  return {
    items: rows.map((r) => ({
      ...r,
      thumbnailUrl: r.thumbnail_path ? (urls.get(r.thumbnail_path) ?? null) : null,
    })),
    total: count ?? rows.length,
  };
}

// ---------------------------------------------------------------------------
// Single submission (polled while processing)
// ---------------------------------------------------------------------------
export async function fetchSubmission(id: string): Promise<Submission> {
  const { data, error } = await supabase.from("submissions").select("*").eq("id", id).single();
  if (error || !data) fail(error, "not found");
  return data;
}

export const TERMINAL = new Set(["done", "failed"]);

// ---------------------------------------------------------------------------
// Full report bundle
// ---------------------------------------------------------------------------
export interface ReportBundle {
  submission: Submission;
  run: AnalysisRun | null;
  findings: Finding[];
  transcript: TranscriptSegment[];
  rules: Map<string, Rule>;
  rulebookVersion: string | null;
  parent: Submission | null;
  parentFindings: Finding[];
  log: ComplianceLog | null;
  mediaUrl: string | null;
  /** URLs of evidence frames, by frame id. */
  frameUrls: Map<string, string>;
  /** Uploaded files whose signed URLs are asked for separately (hooks.ts useReport); null when there are none. */
  unsigned: UnsignedMedia | null;
  /** The signed URLs are on their way: not to be mistaken for deleted media. */
  mediaPending?: boolean;
  /** v2: one outcome per rule considered in the latest run (empty for runs before the v2 engine). */
  ruleChecks: RuleCheck[];
  /** v2: rules of the active release by id (findings and rule checks point at rule ids). */
  rulesById: Map<string, Rule>;
  /** v2: regulatory sources by id (verification badge). */
  sources: Map<string, RegulatorySource>;
}

export interface UnsignedMedia {
  file: string | null;
  frames: { id: string; path: string }[];
}

export type RuleCheck = Tables["rule_checks"]["Row"];
export type RegulatorySource = Tables["regulatory_sources"]["Row"];

async function latestRunWithFindings(submissionId: string) {
  // QA-PERF: the run and its findings in one round trip.
  const { data: runs, error } = await supabase
    .from("analysis_runs")
    .select("*, findings!findings_run_id_fkey(*)")
    .eq("submission_id", submissionId)
    .order("started_at", { ascending: false })
    .order("t_start", { referencedTable: "findings", ascending: true, nullsFirst: false })
    .limit(1);
  if (error) fail(error);
  if (!runs?.[0]) return { run: null, findings: [] as Finding[] };
  const { findings, ...run } = runs[0];
  return { run: run as AnalysisRun, findings: findings as Finding[] };
}

/**
 * Reference data a report can take from the caller's query cache instead of downloading it again (PERF: the active
 * rulebook is ~1 MB of rows). Omitted: fetched here, as before.
 */
export interface ReportShared {
  rulebook?: Promise<Awaited<ReturnType<typeof fetchRulebook>>>;
  sources?: Promise<Tables["regulatory_sources"]["Row"][]>;
  /** The submission row, e.g. shared with a status poll already in flight for it. */
  submission?: Promise<Submission>;
}

/** QA-PERF: the previous version and its latest findings, known from this version's id alone (no wait for its row). */
async function fetchParent(id: string) {
  const { data, error } = await supabase
    .from("submissions")
    .select("parent:parent_id(*, analysis_runs(*, findings!findings_run_id_fkey(*)))")
    .eq("id", id)
    .order("started_at", { referencedTable: "parent.analysis_runs", ascending: false })
    .limit(1, { referencedTable: "parent.analysis_runs" })
    .maybeSingle();
  if (error) return null;
  const row = data as unknown as {
    parent: (Submission & { analysis_runs: { findings: Finding[] }[] }) | null;
  } | null;
  if (!row?.parent) return { parent: null, parentFindings: [] };
  const { analysis_runs, ...parent } = row.parent;
  return { parent: parent as Submission, parentFindings: analysis_runs?.[0]?.findings ?? [] };
}

export async function fetchReport(id: string, shared: ReportShared = {}): Promise<ReportBundle> {
  // One parallel round: Supabase RTT dominates, so nothing here waits on the submission row.
  const [
    submission,
    { run, findings },
    transcriptRes,
    rulebook,
    logRes,
    framesRes,
    checksRes,
    sourcesRes,
    embeddedParent,
  ] = await Promise.all([
    shared.submission ?? fetchSubmission(id),
    latestRunWithFindings(id),
    supabase.from("transcripts").select("*").eq("submission_id", id).maybeSingle(),
    shared.rulebook ?? fetchRulebook(),
    supabase.from("compliance_logs").select("*").eq("submission_id", id).maybeSingle(),
    supabase
      .from("frames")
      .select("id, image_path")
      .eq("submission_id", id)
      // Only server-blurred copies are ever shown (frames may show people, including minors).
      .eq("blurred", true),
    supabase.from("rule_checks").select("*").eq("submission_id", id),
    shared.sources
      ? shared.sources.then(
          (data) => ({ data }),
          () => ({ data: null }),
        )
      : supabase.from("regulatory_sources").select("*"),
    fetchParent(id),
  ]);

  // A historical finding must cite the rulebook used by its own analysis, not today's rules
  // (from PR #1, ahmad daghra). Rules of the run's version override same-code rules of others.
  const runVersionId = run?.rulebook_version_id ?? null;
  const currentRules = runVersionId
    ? rulebook.rules.filter((r) => r.rulebook_version_id === runVersionId)
    : [];

  // QA-PERF: only a report made under an older rulebook needs a second round (its rules).
  const loadRunRules = async (): Promise<Rule[]> => {
    if (!runVersionId || currentRules.length) return currentRules;
    const { data } = await supabase
      .from("rules")
      .select("*")
      .eq("rulebook_version_id", runVersionId);
    return data ?? [];
  };
  const loadParent = async (): Promise<{
    parent: Submission | null;
    parentFindings: Finding[];
  }> => {
    if (!submission.parent_id) return { parent: null, parentFindings: [] };
    if (embeddedParent) return embeddedParent;
    const [{ data }, last] = await Promise.all([
      supabase.from("submissions").select("*").eq("id", submission.parent_id).maybeSingle(),
      latestRunWithFindings(submission.parent_id),
    ]);
    return { parent: data ?? null, parentFindings: data ? last.findings : [] };
  };
  const [runRules, { parent, parentFindings }] = await Promise.all([loadRunRules(), loadParent()]);
  const { mediaUrl, frameUrls, unsigned } = mediaOf(submission, findings, framesRes.data ?? []);

  const segments = Array.isArray(transcriptRes.data?.segments)
    ? (transcriptRes.data.segments as unknown as TranscriptSegment[])
    : [];

  return {
    submission,
    run,
    findings,
    transcript: segments,
    rules: new Map([...rulebook.rules, ...runRules].map((r) => [r.code, r])),
    rulebookVersion: run?.rulebook_version ?? rulebook.version?.version_label ?? null,
    parent,
    parentFindings,
    log: logRes.data ?? null,
    mediaUrl,
    frameUrls,
    unsigned,
    ruleChecks: (checksRes.data ?? []).filter((c) => c.run_id === run?.id),
    rulesById: new Map(rulebook.rules.map((r) => [r.id, r])),
    sources: new Map((sourcesRes.data ?? []).map((x) => [x.id, x])),
  };
}

/** The version's file and the frames its findings point at: demo media at once, uploads still to be signed. */
function mediaOf(
  submission: Submission,
  findings: Finding[],
  frames: { id: string; image_path: string | null }[],
): Pick<ReportBundle, "mediaUrl" | "frameUrls" | "unsigned"> {
  const frameUrls = new Map<string, string>();
  const unsigned: UnsignedMedia = { file: null, frames: [] };
  // Demo media ships with the app (synthetic clips in /public/demo).
  const demoFile = submission.is_demo && submission.file_path?.startsWith("demo:");
  const mediaUrl = demoFile ? submission.file_path!.slice("demo:".length) : null;
  if (!submission.media_deleted_at) {
    if (!demoFile) unsigned.file = submission.file_path || null;
    const wanted = new Set(findings.map((f) => f.evidence_frame_id));
    for (const { id, image_path: path } of frames)
      if (path && wanted.has(id)) {
        // Demo thumbnails ship with the app under /public/demo/evidence: synthetic clip, no people, so they are shown
        // sharp (rows stay blurred=true to pass the filter in fetchReport).
        if (path.startsWith("demo:")) frameUrls.set(id, path.slice("demo:".length));
        else unsigned.frames.push({ id, path });
      }
  }
  return {
    mediaUrl,
    frameUrls,
    unsigned: unsigned.file || unsigned.frames.length ? unsigned : null,
  };
}

/** Signed URLs (an hour long) of an uploaded version's file and evidence frames. */
export async function signMedia(m: UnsignedMedia): Promise<{
  mediaUrl: string | null;
  frameUrls: [id: string, url: string][];
}> {
  const paths = [...(m.file ? [m.file] : []), ...m.frames.map((f) => f.path)];
  const { data } = await supabase.storage.from("media").createSignedUrls(paths, 3600);
  const url = new Map(
    (data ?? []).flatMap((s) => (s.path && s.signedUrl ? [[s.path, s.signedUrl]] : [])),
  );
  return {
    mediaUrl: m.file ? (url.get(m.file) ?? null) : null,
    frameUrls: m.frames.flatMap((f): [string, string][] => {
      const signed = url.get(f.path);
      return signed ? [[f.id, signed]] : [];
    }),
  };
}

// ---------------------------------------------------------------------------
// Create submission + trigger analysis
// ---------------------------------------------------------------------------
export interface NewSubmissionInput {
  userId: string;
  kind: SubmissionKind;
  file: File | null;
  /** JPEG poster frame (video) for thumbnails. */
  poster: Blob | null;
  durationSeconds: number | null;
  textContent: string;
  caption: string;
  title: string;
  platform: Platform;
  productCategory: ProductCategory;
  isPaidAd: boolean;
  hasWrittenContract: boolean;
  aiUsed: boolean;
  licenseNo: string;
  parentId: string | null;
  batchId?: string | null;
  orgId?: string | null;
  campaignId?: string | null;
  /** Adds the upload as the next version of this promotion (v2). Omitted: a new promotion is created. */
  promotionId?: string | null;
}

export async function sha256Hex(data: Blob | string): Promise<string> {
  const buf = typeof data === "string" ? new TextEncoder().encode(data) : await data.arrayBuffer();
  const hash = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}

export type CreateStage = "hashing" | "extracting" | "uploading" | "saving";

async function uploadAll(items: { path: string; blob: Blob; type: string }[], concurrency = 6) {
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const it = items[next++]!;
      const { error } = await supabase.storage
        .from("media")
        .upload(it.path, it.blob, { contentType: it.type, upsert: true });
      if (error) throw new ApiError(error.message, "upload");
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
}

export async function createSubmission(
  input: NewSubmissionInput,
  onStage?: (stage: CreateStage, detail?: { done: number; total: number }) => void,
): Promise<string> {
  const id = crypto.randomUUID();
  const folder = `${input.userId}/${id}`;
  let filePath: string | null = null;
  let thumbPath: string | null = null;
  let audioPath: string | null = null;
  let audioProbe: import("@/lib/speech").SpeechProbe | null = null;

  onStage?.("hashing");
  const sha256 = await sha256Hex(
    input.file ??
      `${input.caption}
${input.textContent}`,
  );

  if (input.file) {
    // Prepare model inputs in the browser: frames (≤ 768 px) and a 16 kHz mono audio track.
    onStage?.("extracting");
    const { extractAudioWithProbe, extractFrames, imageToFrame } = await import("@/lib/extract");
    const frames =
      input.kind === "video"
        ? await extractFrames(input.file, (done, total) => onStage?.("extracting", { done, total }))
        : input.kind === "image"
          ? [await imageToFrame(input.file)].filter((f): f is NonNullable<typeof f> => f !== null)
          : [];
    // PDF: every page (≤ 30) as a JPEG plus its text layer; the analysis reads pages without one.
    const pdf =
      input.kind === "pdf"
        ? await (
            await import("@/lib/pdf")
          ).extractPdf(input.file, (done, total) => onStage?.("extracting", { done, total }))
        : null;
    if (pdf && !pdf.pages.length) throw new ApiError("empty pdf", "upload");
    const extraction = input.kind === "video" ? await extractAudioWithProbe(input.file) : null;
    const audio = extraction?.wav ?? null;
    audioProbe = extraction?.probe ?? null;

    onStage?.("uploading");
    const ext = (
      input.file.name.split(".").pop() || (input.kind === "video" ? "mp4" : "jpg")
    ).toLowerCase();
    filePath = `${folder}/original.${ext}`;
    const { error } = await supabase.storage
      .from("media")
      .upload(filePath, input.file, { contentType: input.file.type || undefined, upsert: false });
    if (error) throw new ApiError(error.message, "upload");

    const assets = frames.map((f) => ({
      path: `${folder}/frames/${String(Math.round(f.t * 1000)).padStart(7, "0")}.jpg`,
      blob: f.blob,
      type: "image/jpeg",
    }));
    if (audio) {
      audioPath = `${folder}/audio.wav`;
      assets.push({ path: audioPath, blob: audio, type: "audio/wav" });
    }
    if (pdf) {
      for (const p of pdf.pages)
        assets.push({
          path: `${folder}/pages/${String(p.page).padStart(4, "0")}.jpg`,
          blob: p.blob,
          type: "image/jpeg",
        });
      assets.push({
        path: `${folder}/pages/text.json`,
        blob: new Blob([JSON.stringify(pdf.pages.map((p) => ({ page: p.page, text: p.text })))], {
          type: "application/json",
        }),
        type: "application/json",
      });
    }
    if (input.poster) {
      thumbPath = `${folder}/thumb.jpg`;
      assets.push({ path: thumbPath, blob: input.poster, type: "image/jpeg" });
    } else if (input.kind === "image") {
      thumbPath = assets[0]?.path ?? filePath;
    } else if (pdf) {
      thumbPath = `${folder}/pages/0001.jpg`;
    }
    await uploadAll(assets);
  }

  onStage?.("saving");
  const { error } = await supabase.from("submissions").insert({
    id,
    user_id: input.userId,
    kind: input.kind,
    title: input.title,
    caption: input.caption,
    text_content: input.kind === "text" ? input.textContent : null,
    platform: input.platform,
    product_category: input.productCategory,
    is_paid_ad: input.isPaidAd,
    has_written_contract: input.hasWrittenContract,
    ai_used: input.aiUsed,
    mawthooq_license_no: input.licenseNo.trim() || null,
    parent_id: input.parentId,
    promotion_id: input.promotionId ?? null,
    batch_id: input.batchId ?? null,
    // A version takes its promotion's workspace in the database (partners are not ordinary members).
    org_id: input.promotionId && !input.campaignId ? null : (input.orgId ?? null),
    campaign_id: input.campaignId ?? null,
    sha256,
    duration_seconds: input.durationSeconds,
    file_path: filePath,
    audio_path: audioPath,
    audio_probe: audioProbe as unknown as Json,
    thumbnail_path: thumbPath,
  });
  if (error) fail(error);

  void triggerAnalysis(id);
  return id;
}

export async function cancelSubmission(id: string): Promise<void> {
  const { error } = await supabase.rpc("cancel_submission", { _sid: id });
  if (error) fail(error);
}

export async function retrySubmission(id: string): Promise<void> {
  const { error } = await supabase.rpc("retry_submission", { _sid: id });
  if (error) fail(error);
  await triggerAnalysis(id);
}

/** Submissions whose last start request failed in this browser session (see `startFailed`). */
const failedStarts = new Set<string>();

/** True when the last request to start this submission's analysis failed in this session. */
export const startFailed = (submissionId: string) => failedStarts.has(submissionId);

/**
 * Starts (or resumes) the analysis pipeline. Uses the signed-in user's JWT. Never throws: a failure
 * is remembered so the processing page can offer a retry immediately.
 */
export async function triggerAnalysis(submissionId: string): Promise<boolean> {
  const { error } = await supabase.functions.invoke("analyze", {
    body: { submission_id: submissionId },
  });
  if (error) {
    failedStarts.add(submissionId);
    console.warn("[analyze] invoke failed:", error.message);
    return false;
  }
  failedStarts.delete(submissionId);
  return true;
}

/** Re-invokes `analyze` for a submission that never started (the function is idempotent). */
export async function startAnalysis(submissionId: string): Promise<void> {
  if (!(await triggerAnalysis(submissionId)))
    throw new ApiError("analyze invoke failed", "network");
}

export async function deleteMedia(submissionId: string): Promise<void> {
  const { error } = await supabase.functions.invoke("cleanup-media", {
    body: { submission_id: submissionId },
  });
  if (error) throw new ApiError(error.message);
}

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------
export type Profile = Tables["profiles"]["Row"];

export async function fetchProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle();
  if (error) fail(error);
  return data;
}

export async function updateProfile(
  userId: string,
  patch: Pick<Profile, "display_name" | "mawthooq_license_no" | "platforms">,
): Promise<void> {
  // R18: UPDATE, not upsert. `authenticated` has no column grant on profiles.id, so the upsert's INSERT … ON CONFLICT
  // DO UPDATE SET id failed with 42501 on every save. The row always exists (created at sign-up); same table, columns
  // and RLS. Zero rows updated is reported, never a silent success.
  const { error, count } = await supabase
    .from("profiles")
    .update(patch, { count: "exact" })
    .eq("id", userId);
  if (error) fail(error);
  if (count === 0) fail(null, "profile_not_found");
}
