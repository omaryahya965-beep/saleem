// QA bug-discovery walk — ISOLATED STACK ONLY (shared Vite preview on :3200 → 5442x, deterministic test provider).
//   node scripts/isolated-stack.mjs run -- node scripts/qa-walk.mjs [--out D:\saleem-shots\qa] [--only a,b]
// Signs in through the real demo-login broker (session injected into the app's storage, so it does not depend on the
// login page design), then drives: new analysis (text, image, PDF, video) → processing → report (evidence, citations,
// advisory / not-evaluated labels) → compliance log → public verify → share link (created through the app's RPC,
// opened signed out) → Ask SALEEM → AI Studio → SALEEM Fix entry → company policies → approval journey pages →
// English LTR → resilience when a newer endpoint is missing (production without migrations).
// Every page: console errors, page errors, HTTP >= 400, skeletons still visible after 15 s, empty <main>.
// Screenshots go to --out (never the repository). Prints a JSON summary; exit 1 when a check fails.
import { chromium } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const apiUrl = (process.env.SUPABASE_LOCAL_URL ?? "").replace(/\/$/, "");
const anon = process.env.SUPABASE_LOCAL_ANON_KEY ?? "";
if (process.env.SALEEM_ISO !== "1" || !/^http:\/\/(127\.0\.0\.1|localhost):544\d\d$/.test(apiUrl)) {
  console.error("qa-walk: run through `node scripts/isolated-stack.mjs run -- node scripts/qa-walk.mjs`");
  process.exit(2);
}
const arg = (k, d) => (process.argv.includes(`--${k}`) ? process.argv[process.argv.indexOf(`--${k}`) + 1] : d);
const base = arg("base", "http://localhost:3200");
const out = arg("out", "D:\\saleem-shots\\qa");
const only = arg("only", "")?.split(",").filter(Boolean);
const want = (k) => !only.length || only.includes(k);
mkdirSync(out, { recursive: true });

const findings = []; // { area, severity, what, where }
const notes = [];
const flag = (area, severity, what, where = "") => {
  findings.push({ area, severity, what, where });
  console.log(`!! [${severity}] ${area}: ${what} ${where}`);
};
const note = (s) => {
  notes.push(s);
  console.log(`   ${s}`);
};

const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
const storageKey = `sb-${new URL(apiUrl).hostname.split(".")[0]}-auth-token`;

async function demoSession(persona) {
  const res = await fetch(`${apiUrl}/functions/v1/demo-login`, {
    method: "POST",
    headers: { apikey: anon, Authorization: `Bearer ${anon}`, "content-type": "application/json" },
    body: JSON.stringify({ persona }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.token_hash) throw new Error(`demo-login ${persona}: ${res.status} ${JSON.stringify(body)}`);
  const db = createClient(apiUrl, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await db.auth.verifyOtp({ type: "magiclink", token_hash: body.token_hash });
  if (error) throw error;
  return { db, session: data.session, user: data.user };
}

async function open(label, { session, lang = "ar", viewport = { width: 1366, height: 900 } } = {}) {
  const ctx = await browser.newContext({ viewport, acceptDownloads: true });
  await ctx.addInitScript(
    ([key, value, l]) => {
      localStorage.setItem("saleem-lang", l);
      if (value) localStorage.setItem(key, value);
    },
    [storageKey, session ? JSON.stringify(session) : "", lang],
  );
  const page = await ctx.newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push(`pageerror: ${e.message.slice(0, 200)}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errs.push(`console: ${m.text().slice(0, 200)}`);
  });
  page.on("response", (r) => {
    const u = r.url();
    if (r.status() >= 400 && !u.includes("/auth/v1/user")) errs.push(`HTTP ${r.status()} ${r.request().method()} ${u.replace(apiUrl, "").slice(0, 140)}`);
  });
  return { ctx, page, errs, label };
}

let shotN = 0;
async function check(s, route, name, { expectText, settle = 15000 } = {}) {
  const { page, errs, label } = s;
  errs.length = 0;
  if (route) await page.goto(`${base}${route}`, { waitUntil: "load" }).catch((e) => flag(label, "high", `navigation failed ${e.message.slice(0, 80)}`, route));
  await page.locator("html[data-app-ready]").waitFor({ state: "attached", timeout: 20000 }).catch(() => flag(label, "high", "app never became ready", route));
  await page.waitForLoadState("networkidle", { timeout: settle }).catch(() => {});
  // A loading page has no text yet: wait for some before judging it empty.
  await page.waitForFunction(() => document.querySelector("main")?.innerText.trim(), null, { timeout: 10000 }).catch(() => {});
  const skeletons = await page.locator('[class*="skeleton-pulse"]:visible').count();
  if (skeletons) {
    await page.waitForTimeout(5000);
    if (await page.locator('[class*="skeleton-pulse"]:visible').count()) flag(label, "medium", `still loading (skeleton) after ~20 s`, route ?? page.url());
  }
  const mainText = ((await page.locator("main").first().innerText().catch(() => "")) ?? "").trim();
  if (!mainText) flag(label, "medium", "empty main", route ?? page.url());
  if (expectText) {
    const ok = await page.getByText(expectText).first().isVisible().catch(() => false);
    if (!ok) flag(label, "medium", `expected text not visible: ${expectText}`, route ?? page.url());
  }
  const shot = join(out, `${String(++shotN).padStart(3, "0")}-${label}-${name}.png`);
  await page.screenshot({ path: shot, fullPage: true }).catch(() => {});
  for (const e of [...new Set(errs)]) flag(label, /pageerror/.test(e) ? "high" : "low", e, route ?? page.url());
  return mainText;
}

const next = (page, lang) => page.getByRole("button", { name: lang === "en" ? "Next" : "التالي" }).last();
/** Drives /new to the end. kind: text | image | pdf | video. Returns the submission id or null. */
async function newAnalysis(s, kind, file, lang = "ar") {
  const { page } = s;
  await page.goto(`${base}/new`);
  await page.locator("html[data-app-ready]").waitFor({ state: "attached" });
  await page.waitForLoadState("networkidle", { timeout: 10000 }).catch(() => {});
  if (kind === "text") {
    await page.getByRole("radio", { name: lang === "en" ? "Text only" : "نص فقط" }).click();
    await page.getByLabel(lang === "en" ? "Post text" : "نص المنشور").fill("كريم ندى يزيل التصبغات خلال 3 أيام فقط ونتائج مضمونة 100٪ لجميع أنواع البشرة!");
  } else {
    // Image and PDF are chosen first: the upload area accepts only the selected type (video by default).
    if (kind === "image") await page.getByRole("radio", { name: lang === "en" ? "Image" : "صورة" }).click();
    if (kind === "pdf") await page.getByRole("radio", { name: "PDF" }).click();
    const input = page.locator('input[type="file"]').first();
    await input.setInputFiles(file);
    await page.waitForTimeout(kind === "video" ? 8000 : 2000);
  }
  for (let i = 0; i < 4; i++) {
    const alert = await page.getByRole("alert").first().innerText({ timeout: 500 }).catch(() => "");
    if (alert && /قناة|channel/i.test(alert)) await page.getByRole("checkbox", { name: /سناب|Snapchat/ }).first().check().catch(() => {});
    if (await page.getByTestId("review-summary").isVisible().catch(() => false)) break;
    await next(page, lang).click().catch(() => {});
    await page.waitForTimeout(600);
  }
  // A required channel blocks step 3 in an organisation; the personal flow has none.
  if (!(await page.getByTestId("review-summary").isVisible().catch(() => false))) {
    await page.getByRole("checkbox", { name: /سناب|Snapchat/ }).first().check().catch(() => {});
    await next(page, lang).click().catch(() => {});
  }
  if (!(await page.getByTestId("review-summary").isVisible().catch(() => false))) {
    flag(s.label, "high", `${kind}: could not reach the review step of /new`, await page.getByRole("alert").first().innerText().catch(() => ""));
    await page.screenshot({ path: join(out, `${String(++shotN).padStart(3, "0")}-${s.label}-new-${kind}-stuck.png`), fullPage: true });
    return null;
  }
  const consent = page.getByRole("checkbox").last();
  await consent.check().catch(() => consent.click());
  await page.locator("[data-testid=start-analysis]:visible").first().click();
  const reached = await page.waitForURL(/\/(checks|promotions)\//, { timeout: 60000 }).then(() => true, () => false);
  if (!reached) {
    flag(s.label, "high", `${kind}: starting the analysis did not open the check/advertisement page`, await page.getByRole("alert").first().innerText().catch(() => ""));
    await page.screenshot({ path: join(out, `${String(++shotN).padStart(3, "0")}-${s.label}-new-${kind}-nostart.png`), fullPage: true });
    return null;
  }
  const m = /checks\/([0-9a-f-]{36})/.exec(page.url());
  return m?.[1] ?? page.url();
}

async function waitReport(s, db, sid, kind) {
  const t0 = Date.now();
  let row;
  for (let i = 0; i < 90; i++) {
    row = (await db.from("submissions").select("id, status, overall_status, error_message, kind").eq("id", sid).maybeSingle()).data;
    if (row && ["done", "failed"].includes(row.status)) break;
    await new Promise((r) => setTimeout(r, 2000));
  }
  note(`${kind}: ${sid} → ${row?.status}/${row?.overall_status ?? "-"} ${row?.error_message ?? ""} in ${Math.round((Date.now() - t0) / 1000)} s`);
  if (!row || row.status !== "done") flag(s.label, "high", `${kind} analysis did not finish (status ${row?.status}, ${row?.error_message ?? ""})`, sid);
  return row;
}

async function inspectReport(s, sid, kind) {
  const text = await check(s, `/checks/${sid}`, `report-${kind}`);
  const { page } = s;
  const summary = await page.getByTestId("result-summary").isVisible().catch(() => false);
  if (!summary && !/promotions/.test(page.url())) flag(s.label, "medium", `${kind}: no result summary on the report`, page.url());
  const groups = await page.getByTestId("finding-group").count();
  const advisory = /استرشادية|advisory/i.test(text);
  const notEvaluated = /لم يُقيَّم|لم تُقيَّم|not evaluated/i.test(text);
  note(`${kind} report: ${groups} finding groups, advisory note=${advisory}, not-evaluated label=${notEvaluated}, url=${page.url().replace(base, "")}`);
  if (!advisory) flag(s.label, "medium", `${kind}: report lacks the «automated findings are advisory» note`, page.url());
  // Every rule reference rendered as a link must point somewhere real (no "#", no empty href).
  const badLinks = await page.locator("main a").evaluateAll((as) => as.filter((a) => !a.getAttribute("href") || a.getAttribute("href") === "#").map((a) => a.textContent?.trim().slice(0, 40)));
  if (badLinks.length) flag(s.label, "low", `${kind}: links without a destination: ${badLinks.join(" | ")}`, page.url());
  return { groups, advisory, notEvaluated };
}

const summary = {};
const tiny = (name, body) => {
  const p = join(out, name);
  writeFileSync(p, body);
  return p;
};
// A minimal one-page text PDF (claims in Latin script so the standard font renders them).
const pdfText = "BT /F1 18 Tf 50 750 Td (Nada Cream removes dark spots in 3 days. 100% guaranteed results.) Tj ET";
const pdf = `%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n4 0 obj<</Length ${pdfText.length}>>stream\n${pdfText}\nendstream endobj\n5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n`;

// ---- 1. Individual: four content types ------------------------------------------------------------------------
if (want("individual")) {
  const ind = await demoSession("individual");
  const s = await open("individual", { session: ind.session });
  await check(s, "/dashboard", "home");
  const kinds = [
    ["text", null],
    ["image", "frontend/public/sample/nada-v1-claim.jpg"],
    ["pdf", tiny("qa-claims.pdf", pdf)],
    ["video", "frontend/public/sample/nada-cream-v1.mp4"],
  ];
  summary.individual = {};
  for (const [kind, file] of kinds) {
    const sid = await newAnalysis(s, kind, file);
    if (!sid || !/^[0-9a-f-]{36}$/.test(sid)) {
      summary.individual[kind] = { started: false, url: sid };
      continue;
    }
    await check(s, null, `processing-${kind}`);
    const row = await waitReport(s, ind.db, sid, kind);
    summary.individual[kind] = { sid, status: row?.status, overall: row?.overall_status };
    if (row?.status === "done") {
      summary.individual[kind].report = await inspectReport(s, sid, kind);
      if (kind === "text") {
        await check(s, `/checks/${sid}/log`, "log-text");
        const pub = await open("anon-verify");
        await check(pub, `/verify/${sid}`, "verify-own", { expectText: /أصلي|Authentic|غير مكتمل|not/i });
        await pub.ctx.close();
        // Share link through the same RPC the share dialog calls, then opened signed out.
        const tok = await ind.db.rpc("create_share_link", { _sid: sid, _days: 7 });
        if (tok.error) flag("individual", "medium", `create_share_link failed: ${tok.error.message}`, sid);
        else {
          const anonS = await open("anon-share");
          await check(anonS, `/share/${tok.data}`, "share-valid");
          const shareText = await anonS.page.locator("main").innerText().catch(() => "");
          if (/غير صالح|isn't valid/.test(shareText)) flag("share", "high", "a freshly created share link is reported invalid", tok.data);
          await anonS.ctx.close();
        }
      }
    }
  }
  await check(s, "/ask", "ask");
  const box = s.page.getByRole("textbox").last();
  if (await box.isVisible().catch(() => false)) {
    await box.fill("هل يجوز أن أقول نتائج مضمونة في إعلان كريم؟");
    await box.press("Enter");
    await s.page.waitForTimeout(12000);
    await check(s, null, "ask-answer");
  } else flag("individual", "medium", "Ask SALEEM has no visible input", "/ask");
  await check(s, "/studio", "studio");
  await check(s, "/promotions", "my-ads");
  await check(s, "/billing", "billing");
  await check(s, "/settings", "settings");
  await check(s, "/rules", "rules");
  await s.ctx.close();
  // English LTR on the same account.
  const en = await open("individual-en", { session: ind.session, lang: "en" });
  for (const r of ["/dashboard", "/new", "/ask", "/studio", "/promotions", "/billing"]) {
    await check(en, r, `en${r.replaceAll("/", "-")}`);
    const dir = await en.page.locator("html").getAttribute("dir");
    if (dir !== "ltr") flag("individual-en", "medium", `html dir=${dir} in English`, r);
    const arabicHeadings = await en.page.locator("main h1, main h2").evaluateAll((hs) => hs.map((h) => h.textContent ?? "").filter((t) => /[\u0600-\u06FF]{3,}/.test(t) && !/[A-Za-z]{3,}/.test(t)));
    if (arabicHeadings.length) flag("individual-en", "low", `Arabic-only headings in English UI: ${arabicHeadings.slice(0, 3).join(" | ")}`, r);
  }
  const sid = summary.individual?.text?.sid;
  if (sid) await check(en, `/checks/${sid}`, "en-report");
  await en.ctx.close();
}

// ---- 2. Organisation: owner, company policies, workflow pages ---------------------------------------------------
if (want("org")) {
  const owner = await demoSession("owner");
  const s = await open("owner", { session: owner.session });
  for (const r of ["/dashboard", "/promotions", "/queue", "/company-rules", "/claims", "/products", "/roles", "/analytics", "/audit", "/billing", "/settings"])
    await check(s, r, r.slice(1).replaceAll("/", "-"));
  // The approval journey seeded by the demo: open each advertisement and its review panel.
  const promos = (await owner.db.from("promotions").select("id, title, review_status").limit(10)).data ?? [];
  note(`owner sees ${promos.length} promotions: ${promos.map((p) => p.review_status).join(", ")}`);
  for (const p of promos.slice(0, 4)) await check(s, `/promotions/${p.id}`, `promo-${p.review_status}`);
  await s.ctx.close();
  for (const persona of ["reviewer", "creator", "viewer", "legal"]) {
    const u = await demoSession(persona);
    const ps = await open(persona, { session: u.session });
    for (const r of ["/dashboard", "/promotions", persona === "reviewer" || persona === "legal" ? "/queue" : "/rules"]) await check(ps, r, r.slice(1));
    const mine = (await u.db.from("promotions").select("id, review_status").limit(3)).data ?? [];
    for (const p of mine.slice(0, 2)) await check(ps, `/promotions/${p.id}`, `promo-${p.review_status}`);
    await ps.ctx.close();
  }
}

// ---- 3. Resilience: a newer endpoint missing (production without the new migrations) --------------------------
if (want("resilience")) {
  const ind = await demoSession("individual");
  for (const [label, pattern] of [
    ["missing-personal_workspaces", "**/rest/v1/personal_workspaces**"],
    ["missing-my_subscription", "**/rest/v1/rpc/my_subscription**"],
    ["missing-authority_coverage", "**/rest/v1/rpc/authority_coverage**"],
  ]) {
    const s = await open(label, { session: ind.session });
    let hits = 0;
    await s.ctx.route(pattern, (route) => {
      hits++;
      return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ code: "PGRST205", message: "Could not find the table in the schema cache" }) });
    });
    await s.page.goto(`${base}/dashboard`);
    await s.page.waitForTimeout(10000);
    note(`${label}: ${hits} requests in ~10 s on /dashboard`);
    if (hits > 10) flag(label, "high", `request storm: ${hits} requests in 10 s while the endpoint answers 404`, "/dashboard");
    await s.page.screenshot({ path: join(out, `${String(++shotN).padStart(3, "0")}-${label}.png`), fullPage: true });
    await s.ctx.close();
  }
}

await browser.close();
writeFileSync(join(out, "qa-walk.json"), JSON.stringify({ at: new Date().toISOString(), summary, findings, notes }, null, 2));
console.log(JSON.stringify({ summary, findings: findings.length }, null, 2));
process.exit(findings.some((f) => f.severity === "high") ? 1 : 0);
