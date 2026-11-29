// VIDEO stream (owner's urgent bug, 2026-11-29): end-to-end proof on the ISOLATED stack that a newly uploaded video
// with Arabic speech gets a real transcript (transcripts row), shown in the report, with its spoken claims evaluated.
//   node scripts/isolated-stack.mjs run -- node backend/eval/e2e-video-iso.mjs [--clip <video>] [--out D:\saleem-shots\video]
//   node scripts/isolated-stack.mjs run -- node backend/eval/e2e-video-iso.mjs --inspect <submission_id>   (no upload,
//        no paid call: server-side audio checks of an existing submission's stored files)
// Signs in through the demo-login broker as the individual persona, drives /new in Chromium (the app's own browser
// extraction runs), waits for the analysis, then reads the records through the user's own session (RLS) and the
// report page. With real AI enabled on the stack (ISO_ALLOW_REAL_AI=1) this makes paid calls through the analyze
// function: its ledger cost is printed so it can be recorded in backend/eval/results/live/external-*.json.
import { chromium } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import fs from "node:fs";
import path from "node:path";

const apiUrl = (process.env.SUPABASE_LOCAL_URL ?? "").replace(/\/$/, "");
const anon = process.env.SUPABASE_LOCAL_ANON_KEY ?? "";
if (process.env.SALEEM_ISO !== "1" || !/^http:\/\/(127\.0\.0\.1|localhost):544\d\d$/.test(apiUrl)) {
  console.error("run through `node scripts/isolated-stack.mjs run -- node backend/eval/e2e-video-iso.mjs`");
  process.exit(2);
}
const arg = (k, d) => (process.argv.includes(`--${k}`) ? process.argv[process.argv.indexOf(`--${k}`) + 1] : d);
const base = arg("base", "http://localhost:3200");
const out = arg("out", "D:\\saleem-shots\\video");
const clip = path.resolve(arg("clip", "backend/tests/fixtures/synthetic/slimming-tea-ar.webm"));
fs.mkdirSync(out, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");

// ---- --inspect: server-side audio evidence for an existing submission (service role, read-only, no AI) ----------
const inspectId = arg("inspect", "");
if (inspectId) {
  const { containerHasAudio, inspectWav, mediaTypeOf } = await import("../supabase/functions/_shared/media/audio.ts");
  const admin = createClient(apiUrl, process.env.SUPABASE_LOCAL_SERVICE_ROLE_KEY ?? "", { auth: { persistSession: false } });
  const { data: sub } = await admin.from("submissions").select("id, kind, file_path, audio_path, audio_probe, duration_seconds").eq("id", inspectId).single();
  const report = { id: sub.id, duration_seconds: sub.duration_seconds, probe: sub.audio_probe };
  if (sub.audio_path) {
    const { data } = await admin.storage.from("media").download(sub.audio_path);
    report.wav = data ? { bytes: data.size, ...inspectWav(new Uint8Array(await data.arrayBuffer())) } : "missing";
  }
  if (sub.file_path) {
    const { data } = await admin.storage.from("media").download(sub.file_path);
    report.original = data ? { bytes: data.size, storage_type: data.type, type: mediaTypeOf(data.type, sub.file_path), audio_stream: containerHasAudio(new Uint8Array(await data.arrayBuffer())) } : "missing";
  }
  console.log(JSON.stringify(report, null, 2));
  process.exit(0);
}

// ---- upload through the app ------------------------------------------------------------------------------------
const res = await fetch(`${apiUrl}/functions/v1/demo-login`, {
  method: "POST", headers: { apikey: anon, Authorization: `Bearer ${anon}`, "content-type": "application/json" },
  body: JSON.stringify({ persona: "individual" }),
});
const body = await res.json().catch(() => ({}));
if (!res.ok || !body.token_hash) throw new Error(`demo-login: ${res.status}`);
const db = createClient(apiUrl, anon, { auth: { persistSession: false, autoRefreshToken: false } });
const { data: auth, error: authErr } = await db.auth.verifyOtp({ type: "magiclink", token_hash: body.token_hash });
if (authErr) throw authErr;
const storageKey = `sb-${new URL(apiUrl).hostname.split(".")[0]}-auth-token`;

const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
const result = { clip: path.basename(clip), at: new Date().toISOString() };
try {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  await ctx.addInitScript(([k, v]) => { localStorage.setItem("saleem-lang", "ar"); localStorage.setItem(k, v); }, [storageKey, JSON.stringify(auth.session)]);
  const page = await ctx.newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push(`pageerror: ${e.message.slice(0, 200)}`));
  const t0 = Date.now();
  await page.goto(`${base}/new`);
  await page.locator("html[data-app-ready]").waitFor({ state: "attached", timeout: 120000 });
  await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
  await page.locator('input[type="file"]').first().setInputFiles(clip);
  await page.waitForTimeout(8000);
  const next = () => page.getByRole("button", { name: "التالي" }).last();
  for (let i = 0; i < 5 && !(await page.getByTestId("review-summary").isVisible().catch(() => false)); i++) {
    const caption = page.getByLabel(/الوصف|الكابشن|نص المنشور/).first();
    if (await caption.isVisible().catch(() => false) && !(await caption.inputValue().catch(() => ""))) await caption.fill("جربت شاي التنحيف الجديد 🔥 كود الخصم SLIM50").catch(() => {});
    await page.getByRole("checkbox", { name: /سناب|Snapchat/ }).first().check().catch(() => {});
    await next().click().catch(() => {});
    await page.waitForTimeout(800);
  }
  if (!(await page.getByTestId("review-summary").isVisible().catch(() => false))) {
    await page.screenshot({ path: path.join(out, `e2e-${stamp}-stuck.png`), fullPage: true });
    throw new Error(`could not reach the review step of /new: ${await page.getByRole("alert").first().innerText().catch(() => "")}`);
  }
  const consent = page.getByRole("checkbox").last();
  await consent.check().catch(() => consent.click());
  await page.locator("[data-testid=start-analysis]:visible").first().click();
  await page.waitForURL(/\/(checks|promotions)\//, { timeout: 120000 });
  const sid = /checks\/([0-9a-f-]{36})/.exec(page.url())?.[1];
  if (!sid) throw new Error(`no check id in ${page.url()}`);
  result.submission_id = sid;
  result.upload_s = Math.round((Date.now() - t0) / 1000);
  console.log("submitted", sid);

  let row;
  for (let i = 0; i < 150; i++) {
    row = (await db.from("submissions").select("status, overall_status, error_message, audio_path, audio_probe, file_path").eq("id", sid).single()).data;
    if (["done", "failed"].includes(row?.status)) break;
    await new Promise((r) => setTimeout(r, 2000));
  }
  result.submission = { status: row.status, overall_status: row.overall_status, error: row.error_message, has_wav: Boolean(row.audio_path), probe: row.audio_probe?.verdict ?? null };
  result.analysis_s = Math.round((Date.now() - t0) / 1000) - result.upload_s;
  const [{ data: tr }, { data: run }, { data: findings }] = await Promise.all([
    db.from("transcripts").select("provider, segments, full_text, requires_human_review, uncertain_segments").eq("submission_id", sid).maybeSingle(),
    db.from("analysis_runs").select("id, status, audio_mode, asr_provider, asr_model, llm_provider, llm_model, cost_usd, step_outputs, provider_trace, coverage").eq("submission_id", sid).order("started_at", { ascending: false }).limit(1).maybeSingle(),
    db.from("findings").select("rule_code, severity, evidence_type, evidence_text, t_start, t_end").eq("submission_id", sid),
  ]);
  result.transcript = tr ? { provider: tr.provider, segments: tr.segments.length, review: tr.requires_human_review, text: tr.full_text, timed: tr.segments.map((s) => [s.start, s.end]) } : null;
  result.run = run ? {
    status: run.status, audio_mode: run.audio_mode, asr: `${run.asr_provider}:${run.asr_model}`, llm: `${run.llm_provider}:${run.llm_model}`,
    cost_usd: run.cost_usd, transcription: run.step_outputs?.transcription ?? null, coverage: run.coverage?.status ?? null,
    trace: (run.provider_trace ?? []).map((t) => `${t.provider}:${t.model}:${t.ok ? "ok" : t.failure}`),
  } : null;
  result.spoken_findings = (findings ?? []).filter((f) => f.evidence_type === "transcript").map((f) => ({ rule: f.rule_code, severity: f.severity, t: f.t_start, quote: f.evidence_text }));
  result.findings = (findings ?? []).map((f) => `${f.rule_code}:${f.evidence_type}:${f.severity}`);

  // ---- the report page ---------------------------------------------------------------------------------------
  await page.goto(`${base}/checks/${sid}`);
  await page.locator("html[data-app-ready]").waitFor({ state: "attached" });
  await page.getByTestId("transcript-panel").waitFor({ timeout: 60000 });
  await page.waitForTimeout(2000);
  const panel = page.getByTestId("transcript-panel");
  result.report = {
    panel_open: await panel.evaluate((d) => d.open),
    lines: await panel.locator("li").allInnerTexts(),
    list_dir: await panel.locator("ol").getAttribute("dir").catch(() => null),
    empty_text: await page.getByTestId("transcript-empty").innerText().catch(() => null),
    status_note: await page.getByTestId("transcript-status").innerText().catch(() => null),
    test_mode_banner: await page.getByTestId("test-mode-banner").isVisible().catch(() => false),
    says_no_speech: (await page.locator("main").innerText()).includes("لا يوجد كلام في المقطع"),
  };
  const lines = panel.locator("li button");
  if (await lines.count() > 1) {
    const video = page.locator("video").first();
    await lines.nth(1).click();
    await page.waitForTimeout(800);
    result.report.seek_after_click = await video.evaluate((v) => v.currentTime).catch(() => null);
  }
  await page.screenshot({ path: path.join(out, `e2e-${stamp}-report.png`), fullPage: true });
  result.page_errors = errs;
} finally {
  await browser.close();
}
const file = path.join(out, `e2e-${stamp}.json`);
fs.writeFileSync(file, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
console.log("result:", file);
