// QA: final actions of the account, individual and content features, in a real browser against a production build on the
// ISOLATED stack (it writes). Every journey makes its own account or demo visit, so each can run alone and again.
//   node scripts/isolated-stack.mjs run -- node scripts/qa-journeys-personal.mjs http://127.0.0.1:4184 [--only=a,b]
// Journeys: signup-personal, signup-org, password-reset, check-text, check-image, check-pdf, check-video, check-validation,
// samples-not-started, stuck-check, fix-text, recheck-finished, studio, ask, ask-org, share-entry, share, usage-counter, billing, settings, archive, account-deletion, notifications
// Accounts other than the ones the sign-up, reset and deletion journeys are about are made with the admin API.
// The stack has no AI key: the corrected text in fix-text is written to the job by the test (see there).
import { chromium } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { readFileSync, readdirSync } from "node:fs";

const api = process.env.SUPABASE_LOCAL_URL ?? "";
if (process.env.SALEEM_ISO !== "1" || !/^http:\/\/(127\.0\.0\.1|localhost):544\d\d\/?$/.test(api)) throw new Error("isolated stack only: node scripts/isolated-stack.mjs run -- …");
const base = process.argv.slice(2).find((a) => !a.startsWith("--")) ?? "http://127.0.0.1:4184";
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base)) throw new Error("local build only");
const MAILPIT = "http://127.0.0.1:54424";
const only = process.argv.find((a) => a.startsWith("--only="))?.slice(7).split(",");
const verbose = process.argv.includes("--verbose");
const noSession = { auth: { persistSession: false, autoRefreshToken: false } };
const db = createClient(api, process.env.SUPABASE_LOCAL_SERVICE_ROLE_KEY, noSession);
const merge = (a, b) => {
  for (const k in b) a[k] = b[k] && typeof b[k] === "object" && a[k] && typeof a[k] === "object" ? merge(a[k], b[k]) : b[k];
  return a;
};
const I18N = "frontend/src/i18n";
const ar = JSON.parse(readFileSync(`${I18N}/ar.json`, "utf8"));
for (const f of readdirSync(`${I18N}/modules`).filter((x) => x.endsWith(".ar.json"))) merge(ar, JSON.parse(readFileSync(`${I18N}/modules/${f}`, "utf8")));

const PASSWORD = "Qa-journey-2026!";
const RISKY = "كريم ندى يزيل التصبغات نهائياً خلال 3 أيام، ونتائج مضمونة 100% لجميع أنواع البشرة.";
const stamp = Date.now().toString(36);
let serial = 0;
const unique = (tag) => `qa-${tag}-${stamp}${++serial}`;

const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
const results = [];
const expect = (ok, what) => {
  if (!ok) throw new Error(what);
};
const one = async (query, what) => {
  const { data, error } = await query;
  if (error) throw new Error(`${what}: ${error.message}`);
  return data;
};
async function until(read, ok, what, ms = 30000) {
  const end = Date.now() + ms;
  let last;
  do {
    last = await read();
    if (ok(last)) return last;
    await new Promise((r) => setTimeout(r, 500));
  } while (Date.now() < end);
  throw new Error(`${what} (last: ${JSON.stringify(last)?.slice(0, 200)})`);
}

/** One journey: its own browser context. Page errors, console errors and answers >= 400 fail it unless `allow`ed. */
async function test(name, run) {
  if (only && !only.includes(name)) return;
  const context = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: "ar-SA", ignoreHTTPSErrors: true, acceptDownloads: true });
  const problems = [];
  const allowed = [];
  const watch = (c) => {
    c.on("weberror", (e) => problems.push(`page error: ${e.error().message.slice(0, 160)}`));
    c.on("console", (m) => {
      // "Failed to load resource" repeats an answer that is already recorded below, with less detail.
      if (m.type() === "error" && !/Failed to load resource/.test(m.text())) problems.push(`console: ${m.text().slice(0, 200)}`);
    });
    c.on("response", (r) => {
      if (r.status() >= 400) problems.push(`${r.status()} ${r.request().method()} ${r.url().replace(/^https?:\/\/[^/]+/, "").slice(0, 140)}`);
    });
  };
  watch(context);
  const t0 = Date.now();
  let failure = null;
  let detail = "";
  let page;
  try {
    page = await context.newPage();
    detail = await run({ context, page, watch, allow: (re) => allowed.push(re) });
  } catch (e) {
    failure = e.message.split("\n").slice(0, 4).join(" ");
    if (verbose && page) {
      console.log(`  at ${page.url()}\n  ${(await page.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 1200)}`);
    }
  }
  const unexpected = problems.filter((p) => !allowed.some((re) => re.test(p)));
  if (unexpected.length) failure = [failure, `unexpected: ${[...new Set(unexpected)].join(" | ")}`].filter(Boolean).join(" — ");
  results.push(!failure);
  console.log(failure ? `✗ ${name} (${((Date.now() - t0) / 1000).toFixed(0)} s): ${failure}` : `✓ ${name} (${((Date.now() - t0) / 1000).toFixed(0)} s): ${detail}`);
  await context.close();
}

const ready = (page) => page.locator("html[data-app-ready]").waitFor({ state: "attached" });
const userId = (page) => page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => /^sb-.*-auth-token$/.test(k)))).user.id);
const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const toast = (page, text) => page.locator("[data-sonner-toast]").filter({ hasText: text }).first().waitFor({ timeout: 15000 });
const bell = (page) => page.getByRole("button", { name: new RegExp(`^${ar.notifications.title}`) });

async function enterDemo(page, persona = "individual") {
  await page.goto(`${base}/login`);
  await ready(page);
  const role = page.getByTestId(`demo-enter-${persona}`);
  await page.getByTestId(persona === "individual" ? "demo-audience-individual" : "demo-open").click();
  if (persona !== "individual" && !(await role.isVisible())) await page.getByTestId("demo-advanced-toggle").click();
  await role.click();
  await page.waitForURL("**/dashboard", { timeout: 30000 });
  await page.locator("main h1").first().waitFor();
}
async function signInForm(page, email, password) {
  await page.goto(`${base}/login`);
  await ready(page);
  const form = page.getByTestId("signin-form");
  await form.locator("input[type=email]").fill(email);
  await form.locator("input[type=password]").fill(password);
  await form.locator("button[type=submit]").click();
}
/** Fixture: a confirmed account with a personal workspace (its creation in the UI is signup-personal's subject). */
async function account(tag, { workspace = true } = {}) {
  const email = `${unique(tag)}@example.test`;
  const made = await db.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { display_name: `حساب ${tag}` } });
  if (made.error) throw new Error(`fixture account: ${made.error.message}`);
  if (workspace) {
    const own = createClient(api, process.env.SUPABASE_LOCAL_ANON_KEY, noSession);
    await one(own.auth.signInWithPassword({ email, password: PASSWORD }), "fixture sign-in");
    await one(own.rpc("ensure_personal_workspace", { _display_name: `حساب ${tag}` }), "fixture workspace");
  }
  return { email, id: made.data.user.id };
}
async function signIn(page, acc) {
  await signInForm(page, acc.email, PASSWORD);
  await page.waitForURL("**/dashboard", { timeout: 30000 });
  await page.getByTestId("personal-dashboard").waitFor({ timeout: 20000 });
}

/** Fills the wizard and stops on its last step. */
async function wizard(page, { kind, text, file, caption, title }) {
  await page.goto(`${base}/new`);
  await page.getByRole("radio", { name: new RegExp(`^${ar.kinds[kind]}`) }).click();
  if (kind === "text") await page.getByRole("textbox", { name: ar.newCheck.textLabel }).fill(text);
  else {
    await page.getByTestId("upload-input").setInputFiles(file);
    await page.getByTestId("upload-preview").waitFor({ timeout: 20000 });
  }
  if (caption) await page.getByRole("textbox", { name: ar.newCheck.captionLabel }).fill(caption);
  await page.locator("[data-testid=wizard-next]:visible").click();
  await page.getByTestId("personal-context").waitFor();
  await page.getByTestId("personal-sector").selectOption("cosmetics");
  await page.getByRole("textbox", { name: ar.newCheck.titleLabel }).fill(title);
  await page.locator("[data-testid=wizard-next]:visible").click();
  await page.getByTestId("review-summary").waitFor();
}
/** The whole check: wizard → processing → report. Returns the submission and promotion ids. */
async function check(page, input) {
  await wizard(page, input);
  await page.getByRole("checkbox", { name: ar.newCheck.consent }).check();
  await page.locator("[data-testid=start-analysis]:visible").click();
  await page.getByTestId("result-summary").waitFor({ timeout: 60000 });
  const sub = await one(db.from("submissions").select("id, promotion_id, kind, status, overall_status, user_id, org_id, file_path").eq("title", input.title).single(), "saved check");
  expect(sub.status === "done" && sub.kind === input.kind && !sub.org_id, `database: ${JSON.stringify(sub)}`);
  const runs = await one(db.from("analysis_runs").select("id").eq("submission_id", sub.id), "runs");
  expect(runs.length === 1, `${runs.length} analysis runs`);
  const findings = await one(db.from("findings").select("id, rule_code, severity").eq("submission_id", sub.id), "findings");
  return { ...sub, findings, shown: await page.getByTestId("finding-group").count(), url: new URL(page.url()).pathname };
}
/** A one-page PDF with a line of text (offsets are right, so it is a valid file). */
function pdf(line) {
  const stream = `BT /F1 18 Tf 60 740 Td (${line}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const at = objects.map((o, i) => {
    const p = out.length;
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return p;
  });
  const xref = out.length;
  out += `xref\n0 6\n0000000000 65535 f \n${at.map((p) => `${String(p).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, "latin1");
}
const summary = (r) => `report shown, ${r.findings.length} findings in the database, ${r.shown} groups on the page, 1 run`;

// ------------------------------------------------------------------------------------------- accounts (7, 8, 10)
async function signUp(page, tag, intent) {
  const email = `${unique(tag)}@example.test`;
  await page.goto(`${base}/signup`);
  await ready(page);
  await page.getByTestId("signup-submit").click();
  await page.getByText(ar.auth.errName).waitFor();
  expect((await page.getByText(ar.auth.errEmail).count()) === 1, "no message for the empty email");
  await page.getByTestId(`signup-intent-${intent}`).check({ force: true });
  await page.getByLabel(ar.auth.displayName).fill("سارة الاختبار");
  await page.getByLabel(ar.auth.email).fill(email);
  await page.getByLabel(ar.auth.password).fill(PASSWORD);
  await page.getByTestId("signup-submit").click();
  await page.waitForURL("**/welcome", { timeout: 20000 });
  await page.getByTestId("welcome-page").waitFor();
  return email;
}

await test("signup-personal", async ({ page, allow }) => {
  const email = await signUp(page, "signup", "personal");
  expect((await page.getByTestId("welcome-personal").getAttribute("aria-checked")) === "true", "personal is not preselected");
  await page.getByTestId("welcome-personal-create").click();
  await page.waitForURL("**/dashboard");
  await page.getByTestId("personal-dashboard").waitFor();
  await page.reload();
  await page.getByTestId("personal-dashboard").waitFor();
  const id = await userId(page);
  const ws = await one(db.from("personal_workspaces").select("display_name, is_demo").eq("user_id", id).single(), "workspace");
  const members = await one(db.from("org_members").select("org_id").eq("user_id", id), "memberships");
  expect(ws.display_name === "سارة الاختبار" && !ws.is_demo && !members.length, `database: ${JSON.stringify({ ws, members })}`);
  // The same email again: refused with a message.
  await page.context().clearCookies();
  await page.evaluate(() => localStorage.clear());
  await page.goto(`${base}/signup`);
  await ready(page);
  await page.getByLabel(ar.auth.displayName).fill("سارة");
  await page.getByLabel(ar.auth.email).fill(email);
  await page.getByLabel(ar.auth.password).fill(PASSWORD);
  allow(/^(400|422) POST \/auth\/v1\/signup/);
  await page.getByTestId("signup-submit").click();
  await page.getByRole("alert").filter({ hasText: ar.auth.errors.userExists }).waitFor();
  return "empty form refused; account → /welcome → personal space, kept after a reload; workspace row, no membership; the same email is refused";
});

await test("signup-org", async ({ page }) => {
  await signUp(page, "signup-org", "organization");
  expect((await page.getByTestId("welcome-organization").getAttribute("aria-checked")) === "true", "organisation is not preselected");
  expect(await page.getByTestId("welcome-org-create").isDisabled(), "an organisation without a name can be created");
  const name = `شركة ${unique("org")}`;
  await page.getByTestId("welcome-org-name").fill(name);
  await page.getByTestId("welcome-org-create").click();
  await page.waitForURL("**/dashboard");
  await page.waitForFunction((n) => document.querySelector("[data-testid=workspace-pill]")?.innerText.includes(n), name, { timeout: 15000 });
  const org = await one(db.from("organizations").select("id, org_members(user_id, role)").eq("name", name).single(), "organisation");
  expect(org.org_members.length === 1 && org.org_members[0].role === "owner" && org.org_members[0].user_id === (await userId(page)), `members: ${JSON.stringify(org.org_members)}`);
  const sub = await one(db.from("subscriptions").select("plan_id, status").eq("org_id", org.id).maybeSingle(), "subscription");
  return `organisation created, the account is its owner, ${sub ? `plan ${sub.plan_id} (${sub.status})` : "no subscription row"}, company dashboard open`;
});

await test("password-reset", async ({ page, allow }) => {
  const acc = await account("reset");
  await page.goto(`${base}/forgot-password`);
  await ready(page);
  await page.getByLabel(ar.auth.email).fill("not-an-email");
  await button(page, ar.auth.sendLink).click();
  await page.getByText(ar.auth.errEmail).waitFor();
  // This build's address is not in the local auth allow list (3000 and 5173 are). Ask for the same path on an allowed
  // origin, and put the served origin back when the link is opened: only the origin is changed, both times.
  await page.route("**/auth/v1/recover**", (route) => {
    const u = new URL(route.request().url());
    const to = new URL(u.searchParams.get("redirect_to"));
    expect(to.origin === base, `redirect_to: ${to}`);
    u.searchParams.set("redirect_to", `http://127.0.0.1:3000${to.pathname}${to.search}`);
    return route.continue({ url: u.toString() });
  });
  await page.getByLabel(ar.auth.email).fill(acc.email);
  await button(page, ar.auth.sendLink).click();
  await page.getByText(ar.auth.linkSent).waitFor();
  const mail = await until(
    async () => (await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${acc.email}`)}`)).json()).messages?.[0],
    Boolean, "no email in Mailpit", 15000);
  const body = await (await fetch(`${MAILPIT}/api/v1/message/${mail.ID}`)).json();
  const link = (body.HTML.match(/href="([^"]*\/verify\?[^"]*)"/) ?? [])[1]?.replaceAll("&amp;", "&");
  expect(link && new URL(link).origin === api.replace(/\/$/, ""), `link: ${link?.slice(0, 80)}`);
  // The link answers with a redirect; it is read here, so no other origin is ever opened.
  const target = new URL((await fetch(link, { redirect: "manual" })).headers.get("location"));
  expect(target.pathname === "/reset-password" && target.hash.includes("access_token"), `the link leads to ${target.origin}${target.pathname}`);
  await page.goto(`${base}${target.pathname}${target.search}${target.hash}`);
  await ready(page);
  await page.getByLabel(ar.auth.newPassword).fill("short");
  await button(page, ar.auth.updatePassword).click();
  await page.getByText(ar.auth.errPassword).waitFor();
  const next = `${PASSWORD}-new`;
  await page.getByLabel(ar.auth.newPassword).fill(next);
  await button(page, ar.auth.updatePassword).click();
  await toast(page, ar.auth.passwordUpdated);
  await page.waitForURL("**/dashboard");
  await page.evaluate(() => localStorage.clear());
  allow(/^400 POST \/auth\/v1\/token/);
  await signInForm(page, acc.email, PASSWORD);
  await page.getByRole("alert").filter({ hasText: ar.auth.errors.invalidCredentials }).waitFor();
  await signInForm(page, acc.email, next);
  await page.waitForURL("**/dashboard");
  return "bad email and short password refused; email link → /reset-password → new password signs in, the old one is refused (origin of the link rewritten, see the comment)";
});

// ------------------------------------------------------------------------------------------- new check (15)
await test("check-text", async ({ page }) => {
  await signIn(page, await account("text"));
  const r = await check(page, { kind: "text", text: RISKY, caption: "اطلبيه الآن", title: unique("نص") });
  expect(r.findings.length > 0 && r.shown > 0, "no finding for a clearly risky text");
  return summary(r);
});
await test("check-image", async ({ page }) => {
  await signIn(page, await account("image"));
  const r = await check(page, { kind: "image", file: "backend/tests/fixtures/synthetic/frame-12s.jpg", caption: RISKY, title: unique("صورة") });
  expect(r.file_path, "no stored file");
  return summary(r);
});
await test("check-pdf", async ({ page }) => {
  await signIn(page, await account("pdf"));
  const file = { name: "ad.pdf", mimeType: "application/pdf", buffer: pdf("Guaranteed results 100% in 3 days") };
  const r = await check(page, { kind: "pdf", file, caption: RISKY, title: unique("ملف") });
  expect(r.file_path, "no stored file");
  return summary(r);
});
await test("check-video", async ({ page }) => {
  await signIn(page, await account("video"));
  const r = await check(page, { kind: "video", file: "backend/tests/fixtures/synthetic/herbal-tea-fixed-ar.webm", caption: RISKY, title: unique("مقطع") });
  const frames = await one(db.from("frames").select("id").eq("submission_id", r.id), "frames");
  expect(r.file_path && frames.length > 0, `file ${r.file_path}, ${frames.length} frames`);
  return `${summary(r)}, ${frames.length} frames stored`;
});
await test("check-validation", async ({ page }) => {
  const acc = await account("validation");
  await signIn(page, acc);
  await page.goto(`${base}/new`);
  const next = page.locator("[data-testid=wizard-next]:visible");
  const alert = (text) => page.getByRole("alert").filter({ hasText: text }).first().waitFor({ timeout: 10000 });
  await next.click();
  await alert(ar.newCheck.errFile);
  const input = page.getByTestId("upload-input");
  await input.setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("x") });
  await alert(ar.flow.upload.errorType.split("{")[0].trim());
  await page.getByRole("radio", { name: new RegExp(`^${ar.kinds.image}`) }).click();
  await input.setInputFiles({ name: "big.jpg", mimeType: "image/jpeg", buffer: Buffer.alloc(26 * 1024 * 1024) });
  await alert(ar.dropzone.errorSize.split("{")[1].split("}")[1].trim());
  await input.setInputFiles({ name: "broken.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not an image") });
  await alert(ar.dropzone.errorRead);
  await page.getByRole("radio", { name: new RegExp(`^${ar.kinds.text}`) }).click();
  await next.click();
  await alert(ar.newCheck.errText);
  await wizard(page, { kind: "text", text: "نص عادي", title: unique("بلا موافقة") });
  await page.locator("[data-testid=start-analysis]:visible").click();
  await alert(ar.newCheck.errConsent);
  const rows = await one(db.from("submissions").select("id").eq("user_id", acc.id), "rows");
  expect(rows.length === 0, `${rows.length} checks were saved`);
  return "no file, wrong type, 26 MB, unreadable image, empty text and missing consent each give a message; nothing saved";
});

// ------------------------------------------------------------------------------------------- not started / stuck
const later = (minutes) => new Date(Date.now() - minutes * 60000).toISOString();

await test("samples-not-started", async ({ page }) => {
  await enterDemo(page);
  const me = await userId(page);
  const samples = await until(() => one(db.from("submissions").select("id, title, promotion_id").eq("user_id", me).eq("status", "queued").eq("attempts", 0).order("title"), "samples"), (x) => x.length > 0, "this visit has no unchecked sample");
  const sample = samples[0];
  const look = async (when) => {
    await page.goto(`${base}/promotions/${sample.promotion_id}`);
    await page.getByTestId("not-started").waitFor({ timeout: 20000 });
    const chip = await page.getByTestId("analysis-status").innerText();
    const panel = await page.getByTestId("personal-ad-panel").innerText();
    const box = await page.getByTestId("not-started").innerText();
    expect(chip.includes(ar.ws.analysis.not_started), `${when}: chip «${chip}»`);
    expect(panel.includes(ar.me.ad.leadUnchecked) && !panel.includes(ar.me.ad.leadRunning), `${when}: panel «${panel.slice(0, 80)}»`);
    expect(box.includes(ar.flow.processing.notStartedTitle), `${when}: box «${box.slice(0, 80)}»`);
    const text = await page.locator("main").innerText();
    expect(!text.includes(ar.me.ad.leadRunning) && !text.includes(ar.flow.processing.title), `${when}: the page says it is being checked`);
    expect((await page.getByTestId("processing-view").count()) === 0, `${when}: running view`);
  };
  await look("fresh");
  for (const m of [15, 30, 60]) {
    await one(db.from("submissions").update({ created_at: later(m) }).eq("user_id", me).eq("status", "queued"), "time shift");
    await one(db.rpc("fail_stuck_submissions"), "fail_stuck_submissions");
    await look(`${m} min`);
    const s = await one(db.from("submissions").select("status, attempts, error_message").eq("id", sample.id).single(), "row");
    expect(s.status === "queued" && s.attempts === 0 && !s.error_message, `${m} min: ${JSON.stringify(s)}`);
  }
  await page.goto(`${base}/promotions`);
  const row = page.getByTestId("personal-library").locator("li").filter({ hasText: sample.title }).first();
  await row.waitFor();
  expect((await row.innerText()).includes(ar.personal.result.unchecked), `library row «${(await row.innerText()).replace(/\s+/g, " ")}»`);
  await row.getByRole("link").first().click();
  await page.getByTestId("not-started-start").click();
  await page.getByTestId("result-summary").waitFor({ timeout: 60000 });
  await page.waitForFunction((t) => document.querySelector("[data-testid=analysis-status]")?.textContent.includes(t), ar.ws.analysis.done, { timeout: 15000 }).catch(() => {});
  const chip = await page.getByTestId("analysis-status").innerText();
  const s = await one(db.from("submissions").select("status, attempts").eq("id", sample.id).single(), "row");
  expect(s.status === "done", `after start: ${JSON.stringify(s)}`);
  expect([ar.ws.analysis.done, ar.ws.analysis.partial].some((t) => chip.includes(t)), `after start the chip says «${chip}»`);
  return `«${sample.title}»: not checked when fresh and after 15, 30, 60 min with the stuck job run each time; start → done, chip «${chip.split("\n").pop()}»`;
});

await test("stuck-check", async ({ page }) => {
  await signIn(page, await account("stuck"));
  const r = await check(page, { kind: "text", text: RISKY, title: unique("عالق") });
  // A worker that died: claimed once, last heartbeat 15 minutes ago.
  await one(db.from("submissions").update({ status: "analyzing", attempts: 1, progress: 45, current_step: "llm", overall_status: null, analyzed_at: null, created_at: later(20), heartbeat_at: later(15) }).eq("id", r.id), "time shift");
  await page.goto(`${base}/promotions/${r.promotion_id}`);
  await page.getByTestId("processing-view").waitFor();
  expect((await page.getByTestId("processing-view").getAttribute("data-state")) === "running", "not shown as running before the job");
  await one(db.rpc("fail_stuck_submissions"), "fail_stuck_submissions");
  await page.reload();
  await page.locator("[data-testid=processing-view][data-state=failed]").waitFor({ timeout: 15000 });
  const s = await one(db.from("submissions").select("status, error_message").eq("id", r.id).single(), "row");
  expect(s.status === "failed" && s.error_message === "code:stuck_timeout", JSON.stringify(s));
  const reason = await page.getByTestId("processing-view").innerText();
  expect(reason.includes(ar.pipelineErrors.stuck_timeout), "the reason is not shown");
  await button(page.getByTestId("processing-view"), ar.processing.retry).click();
  await page.getByTestId("result-summary").waitFor({ timeout: 60000 });
  const after = await one(db.from("submissions").select("status, error_message").eq("id", r.id).single(), "row");
  expect(after.status === "done" && !after.error_message, `after the retry: ${JSON.stringify(after)}`);
  return "an old heartbeat becomes failed (stuck_timeout) with its reason; «retry» completes the check";
});

// ------------------------------------------------------------------------------------------- correct and re-check (18)
await test("fix-text", async ({ page }) => {
  await signIn(page, await account("fix"));
  const r = await check(page, { kind: "text", text: RISKY, caption: "نتائج مضمونة", title: unique("تصحيح") });
  await page.getByTestId("personal-fix").click();
  await page.waitForURL("**/fix");
  await page.getByTestId("fix-text-start").click();
  await page.getByTestId("fix-setup").waitFor();
  await page.getByTestId("fix-setup-next").click();
  await page.getByTestId("fix-confirm").waitFor();
  await page.getByText(ar.fix.confirm.notConfigured).waitFor();
  expect(await page.getByTestId("fix-generate").isDisabled(), "generation is offered without a provider");
  // MOCK: no AI key here, so the test writes the proposal the provider would have written. Everything after it is real.
  const job = await one(db.from("correction_jobs").select("id, status, selected_finding_ids").eq("promotion_id", r.promotion_id).single(), "job");
  expect(job.status === "draft" && job.selected_finding_ids.length > 0, `job: ${JSON.stringify(job)}`);
  const script = "كريم ندى للعناية اليومية بالبشرة. استخدميه وفق التعليمات على العبوة.";
  await one(db.from("correction_jobs").update({ status: "ready", provider: "test", model: "qa-mock", plan: [], proposal: { caption: "كريم ندى للعناية اليومية", script, disclosures: ["#إعلان"], changes: [{ before: "نتائج مضمونة 100%", after: "للعناية اليومية", reason_ar: "ادعاء مطلق" }], limitations: [] } }).eq("id", job.id), "mock proposal");
  await page.reload();
  await page.getByTestId("fix-review").waitFor();
  const edited = `${script} تختلف النتائج من شخص لآخر.`;
  await page.getByRole("textbox", { name: ar.fix.review.script }).fill(edited);
  await page.getByTestId("fix-accept").click();
  await toast(page, ar.fix.review.acceptedToast);
  await page.waitForURL((u) => u.pathname === `/promotions/${r.promotion_id}`);
  const v2 = await until(() => one(db.from("submissions").select("id, status, version_no, text_content, parent_id, correction_job_id").eq("promotion_id", r.promotion_id).eq("version_no", 2).maybeSingle(), "version 2"), (x) => x?.status === "done", "version 2 was not checked", 60000);
  expect(v2.text_content.includes(edited) && v2.text_content.includes("#إعلان") && v2.parent_id === r.id, `version 2: ${JSON.stringify(v2)}`);
  const done = await one(db.from("correction_jobs").select("status, result_submission_id").eq("id", job.id).single(), "job");
  expect(done.status === "accepted" && done.result_submission_id === v2.id, `job: ${JSON.stringify(done)}`);
  await page.getByTestId("result-summary").waitFor({ timeout: 30000 });
  expect((await page.getByRole("navigation", { name: ar.promo.versions }).getByRole("button").count()) === 2, "the page does not list two versions");
  await page.getByRole("tab", { name: ar.ws.tab.compare }).click();
  await page.getByTestId("compare-summary").waitFor();
  await page.getByTestId("findings-diff").waitFor();
  const diff = await page.getByTestId("text-diff").innerText();
  expect(diff.includes("مضمونة") && diff.includes("تختلف النتائج"), "the comparison lacks one of the texts");
  const f2 = await one(db.from("findings").select("id, run_id").eq("submission_id", v2.id), "findings");
  return `setup → job (${job.selected_finding_ids.length} findings) → proposal MOCKED in the database → edited and accepted → version 2 checked → comparison; findings ${r.findings.length} → ${f2.length}`;
});

/** «Check again» on a finished advertisement: the page says a check started, so one must run. */
await test("recheck-finished", async ({ page }) => {
  await signIn(page, await account("again"));
  const r = await check(page, { kind: "text", text: RISKY, title: unique("إعادة") });
  // No new run may start: the version is unchanged (D273).
  let sent = 0;
  page.on("request", (x) => x.url().includes("/functions/v1/analyze") && x.method() === "POST" && sent++);
  await page.getByTestId("personal-reanalyze").click();
  await toast(page, ar.me.action.recheckSame);
  await page.waitForTimeout(1500);
  expect(sent === 0, `${sent} checks started`);
  const runs = (await db.from("analysis_runs").select("id").eq("submission_id", r.id)).data.length;
  expect(runs === 1, `${runs} runs`);
  return "the page says the saved result stands and starts nothing";
});

// ------------------------------------------------------------------------------------------- studio (30), ask (31)
await test("studio", async ({ page }) => {
  await signIn(page, await account("studio"));
  await page.goto(`${base}/studio`);
  await page.getByTestId("studio").waitFor();
  const product = unique("منتج");
  await page.getByTestId("studio-product-name").fill(product);
  await page.getByTestId("studio-verified").fill("يرطّب البشرة طوال اليوم\nمناسب للاستخدام اليومي");
  await page.getByTestId("studio-verified").blur();
  const next = page.getByTestId("studio-next");
  for (let i = 0; i < 3; i++) await next.click(); // direction, context, script (which saves the draft)
  await page.waitForURL(/draft=/);
  const draftId = new URL(page.url()).searchParams.get("draft");
  await page.getByTestId("studio-generate").click();
  await page.getByTestId("studio-scenes").waitFor({ timeout: 30000 });
  const scenes = await page.getByTestId("studio-scenes").locator("> li").count();
  await page.getByTestId("studio-review").click();
  const reviewed = await until(() => one(db.from("studio_drafts").select("status, script_provider").eq("id", draftId).single(), "draft"), (d) => d.status === "reviewed", "the script was not reviewed", 20000);
  // The draft is kept: open it again from its address.
  await page.reload();
  await page.getByTestId("studio-scenes").waitFor({ timeout: 20000 });
  await next.click();
  await page.getByTestId("studio-generate-voice").waitFor();
  // Voices are downloaded models run in the browser: skipped (no download here); a video without a voice is allowed.
  await next.click();
  await page.getByTestId("studio-render").click();
  await page.getByTestId("studio-rendered").waitFor({ timeout: 90000 });
  await next.click();
  await page.getByTestId("studio-accept").click();
  await page.waitForURL(/\/(checks|promotions)\//, { timeout: 60000 });
  await page.getByTestId("result-summary").waitFor({ timeout: 60000 });
  const d = await one(db.from("studio_drafts").select("status, result_promotion_id, result_submission_id").eq("id", draftId).single(), "draft");
  const s = await one(db.from("submissions").select("kind, status, ai_used, file_path").eq("id", d.result_submission_id).single(), "advertisement");
  expect(d.status === "accepted" && d.result_promotion_id && s.kind === "video" && s.status === "done" && s.ai_used && s.file_path, JSON.stringify({ d, s }));
  return `draft → script (${reviewed.script_provider}, ${scenes} scenes) → review → reopened → video rendered without a voice → accepted as an advertisement → checked`;
});

await test("ask", async ({ page }) => {
  await signIn(page, await account("ask"));
  await page.goto(`${base}/ask`);
  await page.getByTestId("ask-examples").getByRole("button").first().click();
  const answer = page.getByTestId("ask-answer");
  await answer.waitFor({ timeout: 30000 });
  const links = await answer.locator("a[href^='/']").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  expect(links.length > 0, `an answer without sources: ${(await answer.innerText()).slice(0, 120)}`);
  const note = (await answer.innerText()).includes(ar.ask.noModelNote);
  await page.locator("#ask-input").fill("ما شروط إعلان مستحضرات التجميل؟");
  await page.getByTestId("ask-send").click();
  await page.waitForFunction(() => document.querySelectorAll("main article").length === 2, null, { timeout: 30000 });
  await answer.locator("a[href^='/']").first().click();
  await page.waitForURL(/\/(rules|promotions)/);
  await page.locator("main h1").first().waitFor();
  return `example and typed question answered with sources (${links.length} links${note ? ", «no model» note" : ""}); a source opens ${new URL(page.url()).pathname}`;
});

/** In a company it needs the organisation's ask_saleem switch, which the demo organisation has on. */
await test("ask-org", async ({ page }) => {
  await enterDemo(page, "owner");
  await page.goto(`${base}/ask`);
  await page.locator("#ask-input").fill("ما شروط الإفصاح عن الإعلان المدفوع؟");
  await page.getByTestId("ask-send").click();
  const answer = page.getByTestId("ask-answer");
  await answer.waitFor({ timeout: 30000 });
  const links = await answer.locator("a[href^='/']").count();
  expect(links > 0, `an answer without sources: ${(await answer.innerText()).slice(0, 120)}`);
  return `the demo company owner gets an answer with ${links} source links`;
});

// ------------------------------------------------------------------------------------------- share link (22)
await test("share-entry", async ({ page }) => {
  await signIn(page, await account("share-entry"));
  const r = await check(page, { kind: "text", text: RISKY, title: unique("مشاركة") });
  await page.goto(`${base}/checks/${r.id}`); // an old link lands on the same page
  await page.waitForURL(/\/promotions\//);
  await page.getByTestId("result-summary").waitFor();
  const controls = page.locator("main").getByRole("button", { name: new RegExp(`${ar.report.moreActions}|${ar.report.share}|${ar.share.title}`) });
  expect((await controls.count()) > 0, "the owner has no control to share the report: neither «share» nor the «more actions» menu is on the page");
  return "the report offers sharing";
});
await test("share", async ({ context, page, watch }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: base });
  const acc = await account("share");
  await signIn(page, acc);
  const r = await check(page, { kind: "text", text: RISKY, title: unique("مشاركة") });
  await page.goto(`${base}/checks/${r.id}`);
  await page.getByTestId("result-summary").waitFor();
  const openShare = async () => {
    await page.getByRole("button", { name: ar.report.moreActions }).click();
    await page.getByRole("menuitem", { name: ar.report.share }).click();
    return page.getByRole("dialog");
  };
  let dialog = await openShare();
  await button(dialog, ar.share.create).click();
  await toast(page, ar.share.copied);
  const url = await page.evaluate(() => navigator.clipboard.readText());
  expect(url.startsWith(`${base}/share/`), `copied: ${url}`);
  expect((await dialog.locator("code").innerText()) === url, "the listed link differs from the copied one");
  const out = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: "ar-SA", ignoreHTTPSErrors: true });
  watch(out);
  try {
    const guest = await out.newPage();
    await guest.goto(url);
    await guest.getByRole("heading", { name: ar.share.yourDecision }).waitFor();
    await button(guest, ar.share.requestChanges).click();
    await guest.getByText(ar.auth.errName).waitFor();
    await guest.getByLabel(ar.share.name).fill("علامة الاختبار");
    await guest.getByLabel(ar.share.comment).fill("نرجو حذف كلمة مضمونة");
    await button(guest, ar.share.requestChanges).click();
    await toast(guest, ar.share.sent);
    await guest.getByText("نرجو حذف كلمة مضمونة").last().waitFor();
    const saved = await one(db.from("share_reviews").select("decision, comment, reviewer_name").eq("submission_id", r.id).single(), "decision");
    expect(saved.decision === "changes_requested" && saved.reviewer_name === "علامة الاختبار", JSON.stringify(saved));
    const note = await one(db.from("notifications").select("id, read_at").eq("user_id", acc.id).eq("kind", "share_review").single(), "notification");
    expect(!note.read_at, "the notification is already read");
    await page.reload();
    await bell(page).click();
    await page.getByRole("menuitem").filter({ hasText: `علامة الاختبار: ${ar.share.decision.changes_requested}` }).waitFor({ timeout: 15000 });
    await page.keyboard.press("Escape");
    await page.getByRole("menu").waitFor({ state: "detached" });
    dialog = await openShare();
    await dialog.getByText("نرجو حذف كلمة مضمونة").waitFor();
    await dialog.getByRole("button", { name: ar.share.revoke }).click();
    await dialog.locator("code").waitFor({ state: "detached" });
    const l = await one(db.from("share_links").select("revoked_at").eq("submission_id", r.id).single(), "link");
    expect(l.revoked_at, "not revoked in the database");
    await guest.reload();
    await guest.getByText(ar.share.invalidTitle).waitFor();
    expect(!(await guest.locator("main").innerText()).includes("مضمونة"), "a revoked link shows the report");
  } finally {
    await out.close();
  }
  return "created and copied; opened signed out; name required; decision saved, seen by the owner with a notification; revoked → invalid page";
});

// ------------------------------------------------------------------------------------------- billing, settings, archive (39)
await test("usage-counter", async ({ page }) => {
  const acc = await account("usage");
  await signIn(page, acc);
  await check(page, { kind: "text", text: RISKY, title: unique("رصيد") });
  const used = () => page.evaluate(() => Number(document.querySelector("[data-testid=app-sidebar]")?.innerText.match(/(\d+) من \d+/)?.[1] ?? -1));
  await page.waitForTimeout(25000); // longer than one round of the notifications, which refresh the lists
  const shown = await used();
  await page.reload();
  await page.getByTestId("result-summary").waitFor();
  const reloaded = await until(used, (n) => n >= 0, "no counter in the sidebar", 10000);
  await page.waitForTimeout(1500);
  const settled = await used();
  expect(settled === 1, `after a reload the sidebar says ${reloaded} then ${settled}, one check was made`);
  expect(shown === settled, `25 s after the check the sidebar still says ${shown} checks used; ${settled} after a reload`);
  return "the sidebar counts the check without a reload";
});

await test("billing", async ({ page }) => {
  const acc = await account("billing");
  await signIn(page, acc);
  await page.goto(`${base}/billing`);
  await page.getByTestId("billing-current").waitFor();
  const before = await page.getByTestId("billing-plan-name").innerText();
  await page.getByTestId("billing-choose-creator").click();
  await page.getByTestId("checkout-summary").waitFor();
  const total = await page.getByTestId("checkout-total").innerText();
  await page.getByTestId("checkout-confirm").click();
  const done = page.locator("[data-sonner-toast]").first();
  await done.waitFor();
  const paid = await until(() => one(db.from("subscriptions").select("id, plan_id, status, cancel_at_period_end, simulated").eq("user_id", acc.id).maybeSingle(), "subscription"), (s) => s?.plan_id === "creator", "no subscription");
  expect(paid.status === "active" && paid.simulated, JSON.stringify(paid));
  await page.waitForFunction((b) => document.querySelector("[data-testid=billing-plan-name]")?.textContent !== b, before, { timeout: 10000 });
  await page.reload();
  const after = await page.getByTestId("billing-plan-name").innerText();
  const saved = await one(db.from("billing_events").select("invoice_no, status, total_sar").eq("subscription_id", paid.id).not("invoice_no", "is", null).single(), "invoice");
  const invoice = saved.invoice_no;
  const line = page.getByTestId("billing-history").locator("tbody tr").filter({ hasText: invoice });
  await line.waitFor({ timeout: 10000 });
  expect(saved.status === "simulated_paid" && (await line.innerText()).includes(ar.billing.history.paid), `invoice ${JSON.stringify(saved)}, line «${await line.innerText()}»`);
  await page.getByTestId("billing-cancel").click();
  await toast(page, ar.billing.cancelled);
  await until(() => one(db.from("subscriptions").select("cancel_at_period_end").eq("id", paid.id).single(), "subscription"), (s) => s.cancel_at_period_end, "the cancellation is not saved");
  await page.reload();
  await button(page.getByTestId("billing-current"), ar.billing.resume).waitFor();
  return `${before} → ${after} for ${total.trim()} (simulated), invoice ${invoice} listed after a reload; cancel saved and shown («resume» offered)`;
});

await test("settings", async ({ page }) => {
  const acc = await account("settings");
  await signIn(page, acc);
  await page.goto(`${base}/settings`);
  const name = page.getByTestId("personal-settings-name");
  await name.waitFor();
  const value = `اسم ${unique("n")}`;
  await name.fill(value);
  await page.getByRole("button", { name: ar.platforms.tiktok, exact: true }).click();
  await page.getByTestId("personal-settings-save").click();
  await toast(page, ar.settings.saved);
  const notify = page.getByRole("switch", { name: ar.settings.notifyEmail });
  const was = await notify.getAttribute("aria-checked");
  await notify.click();
  await until(() => one(db.from("profiles").select("notify_email").eq("id", acc.id).single(), "profile"), (p) => String(p.notify_email) !== was, "the preference is not saved");
  await page.getByRole("radio", { name: "English" }).click();
  await until(() => one(db.from("profiles").select("preferred_lang").eq("id", acc.id).single(), "profile"), (p) => p.preferred_lang === "en", "the language is not saved");
  await page.reload();
  await name.waitFor();
  expect((await page.locator("html").getAttribute("lang")) === "en" && (await page.locator("html").getAttribute("dir")) === "ltr", "the language is lost on a reload");
  expect((await name.inputValue()) === value, `the name is «${await name.inputValue()}» after a reload`);
  expect((await page.getByRole("switch").first().getAttribute("aria-checked")) !== was, "the preference is lost on a reload");
  expect((await page.getByRole("button", { name: "TikTok", exact: true }).getAttribute("aria-pressed")) === "true", "the platform is lost on a reload");
  const p = await one(db.from("profiles").select("display_name, platforms").eq("id", acc.id).single(), "profile");
  const w = await one(db.from("personal_workspaces").select("display_name").eq("user_id", acc.id).single(), "workspace");
  expect(p.display_name === value && w.display_name === value && p.platforms.includes("tiktok"), JSON.stringify({ p, w }));
  return "name, platform, email preference and language saved, kept after a reload, and in the database";
});

await test("archive", async ({ page }) => {
  const acc = await account("archive");
  await signIn(page, acc);
  await page.goto(`${base}/archive`);
  await page.getByTestId("archive-drop").waitFor();
  const clip = readFileSync("backend/tests/fixtures/synthetic/herbal-tea-fixed-ar.webm");
  const names = [unique("clip-a"), unique("clip-b")];
  await page.locator("main input[type=file]").setInputFiles(names.map((n) => ({ name: `${n}.webm`, mimeType: "video/webm", buffer: clip })));
  const start = page.getByTestId("archive-start");
  await until(() => start.isEnabled(), Boolean, "the clips were not accepted", 20000);
  await start.click();
  await page.waitForURL(/\/archive\/[0-9a-f-]{36}/, { timeout: 60000 });
  const id = new URL(page.url()).pathname.split("/").pop();
  for (const n of names) await page.locator("main").getByText(n, { exact: true }).waitFor({ timeout: 15000 });
  const rows = await until(() => one(db.from("submissions").select("title, status").eq("batch_id", id), "batch"), (x) => x.length === 2 && x.every((s) => s.status === "done"), "the two checks did not finish", 60000);
  await page.reload();
  for (const n of names) await page.locator("main").getByText(n, { exact: true }).waitFor({ timeout: 15000 });
  const [csv] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: ar.archive.csv }).click()]);
  const text = readFileSync(await csv.path(), "utf8");
  expect(names.every((n) => text.includes(n)), "the CSV lacks a clip");
  await page.locator("main").getByText(names[0], { exact: true }).click();
  await page.getByTestId("result-summary").waitFor({ timeout: 20000 });
  await page.goto(`${base}/archive`);
  await page.locator(`main a[href='/archive/${id}']`).waitFor();
  return `${rows.length} clips uploaded and checked; batch page, CSV, a clip's report and the batch in the history`;
});

await test("account-deletion", async ({ page, allow }) => {
  const acc = await account("delete");
  await signIn(page, acc);
  const title = unique("حذف");
  await check(page, { kind: "text", text: RISKY, title });
  await page.goto(`${base}/settings`);
  const [file] = await Promise.all([page.waitForEvent("download", { timeout: 20000 }), button(page, ar.settings.export).click()]);
  await toast(page, ar.settings.exportDone);
  const data = JSON.parse(readFileSync(await file.path(), "utf8"));
  expect(JSON.stringify(data).includes(title), "the export lacks the check");
  await page.locator("summary").filter({ hasText: ar.settings.deleteTitle }).click();
  await button(page, ar.settings.delete).click();
  const dialog = page.getByRole("dialog");
  const confirm = button(dialog, ar.settings.deleteConfirm);
  expect(await confirm.isDisabled(), "deletion is possible without typing the email");
  await dialog.getByRole("textbox").fill(acc.email);
  allow(/^(401|403) POST \/auth\/v1\/logout/); // the session's user no longer exists
  // The page is still open when the cache is cleared, so it asks again without a session; nothing of it is shown.
  allow(/^401 (POST \/rest\/v1\/rpc\/(my_usage|personal_ai_allowances|my_subscription)|GET \/rest\/v1\/personal_workspaces)/);
  await confirm.click();
  await page.waitForURL((u) => u.pathname === "/", { timeout: 20000 });
  const gone = await db.auth.admin.getUserById(acc.id);
  expect(!gone.data?.user, "the account still exists");
  for (const [table, column] of [["submissions", "user_id"], ["personal_workspaces", "user_id"], ["profiles", "id"], ["promotions", "owner_id"]]) {
    const left = await one(db.from(table).select("*").eq(column, acc.id), table);
    expect(left.length === 0, `${left.length} rows left in ${table}`);
  }
  allow(/^400 POST \/auth\/v1\/token/);
  await signInForm(page, acc.email, PASSWORD);
  await page.getByRole("alert").filter({ hasText: ar.auth.errors.invalidCredentials }).waitFor();
  return "export has the check; the email must be typed; account, workspace, profile, advertisements and checks gone; sign-in refused";
});

// ------------------------------------------------------------------------------------------- notifications (14)
await test("notifications", async ({ page, allow }) => {
  const acc = await account("notify");
  await signIn(page, acc);
  const title = unique("إشعار");
  await check(page, { kind: "text", text: RISKY, title });
  // Arrives by itself: the bell asks every 20 seconds.
  await page.waitForFunction((t) => [...document.querySelectorAll("button[aria-label]")].some((b) => b.getAttribute("aria-label") === `${t}: 1`), ar.notifications.title, { timeout: 30000 });
  const unread = async () => (await one(db.from("notifications").select("id").eq("user_id", acc.id).is("read_at", null), "notifications")).length;
  expect((await unread()) === 1, "not one unread notification in the database");
  const openAndClose = async () => {
    await bell(page).click();
    await page.getByRole("menuitem").filter({ hasText: title }).waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("menu").waitFor({ state: "detached" });
  };
  // MOCK: the request that marks them as read fails once.
  let aborted = 0;
  const failing = (route) => (route.request().method() === "PATCH" ? (aborted++, route.abort()) : route.continue());
  await page.route("**/rest/v1/notifications**", failing);
  await openAndClose();
  await page.waitForTimeout(1500);
  expect(aborted > 0, "no request to mark as read");
  expect((await unread()) === 1 && (await bell(page).getAttribute("aria-label")).endsWith(": 1"), "marked as read although the request failed");
  await page.unroute("**/rest/v1/notifications**", failing);
  await openAndClose();
  await until(unread, (n) => n === 0, "still unread after closing", 10000);
  await page.waitForFunction((t) => [...document.querySelectorAll("button[aria-label]")].some((b) => b.getAttribute("aria-label") === t), ar.notifications.title, { timeout: 10000 });
  await page.reload();
  await bell(page).click();
  await page.getByRole("menuitem").filter({ hasText: title }).click();
  await page.waitForURL(/\/promotions\//);
  return `arrived without a reload with count 1; ${aborted} failed request(s): no error, still unread; read on close, kept after a reload; opens the advertisement`;
});

await browser.close();
console.log(`\n${results.filter(Boolean).length}/${results.length} personal journeys passed`);
process.exit(results.length && results.every(Boolean) ? 0 : 1);
