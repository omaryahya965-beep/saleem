// QA: visitors who share a demo role must not disturb each other. Real browsers (one isolated context per visitor), a
// production build and the ISOLATED stack only (it writes demo sessions).
//   node scripts/isolated-stack.mjs run -- node scripts/qa-demo-isolation.mjs http://127.0.0.1:4183 [--roles=owner,creator]
// For each role: A and B sign in with the demo button. A leaves (account menu), then a third visitor's two-hour demo
// limit ends. After each, B must still pass every check that asks the auth server: getUser, an Edge Function and a
// renewed session; and B's next page must load. A must really be signed out: no session left in the browser and the
// refresh token refused.
import { chromium } from "@playwright/test";

const api = process.env.SUPABASE_LOCAL_URL ?? "";
const anon = process.env.SUPABASE_LOCAL_ANON_KEY;
if (process.env.SALEEM_ISO !== "1" || !/^http:\/\/(127\.0\.0\.1|localhost):544\d\d\/?$/.test(api)) throw new Error("isolated stack only: node scripts/isolated-stack.mjs run -- …");
const args = process.argv.slice(2);
const base = args.find((a) => !a.startsWith("--")) ?? "http://127.0.0.1:4183";
const roles = args.find((a) => a.startsWith("--roles="))?.slice(8).split(",") ?? ["owner", "admin", "compliance_lead", "reviewer", "legal", "creator", "external_uploader", "external_reviewer", "viewer", "individual"];
const LIMIT = 2 * 60 * 60 * 1000;
const browser = await chromium.launch();

const session = (page) =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => /^sb-.*-auth-token$/.test(k));
    return key ? JSON.parse(localStorage.getItem(key)) : null;
  });
async function visitor(persona, clock) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: "ar-SA" });
  const page = await context.newPage();
  if (clock) await page.clock.install();
  await page.goto(`${base}/login`);
  await page.locator("html[data-app-ready]").waitFor({ state: "attached" });
  if (persona === "individual") await page.getByTestId("demo-audience-individual").click();
  else {
    await page.getByTestId("demo-open").click();
    if (!(await page.getByTestId(`demo-enter-${persona}`).isVisible())) await page.getByTestId("demo-advanced-toggle").click();
  }
  await page.getByTestId(`demo-enter-${persona}`).click();
  await page.waitForURL("**/dashboard", { timeout: 30_000 });
  await page.locator("main h1").first().waitFor();
  return { page, context, session: await session(page) };
}
const status = async (path, token, init = {}) =>
  (await fetch(`${api}${path}`, { ...init, headers: { apikey: anon, authorization: `Bearer ${token}`, "content-type": "application/json" } })).status;
/** What the auth server and the functions still answer to this session. */
async function health(v) {
  const s = (await session(v.page)) ?? v.session;
  const user = await status("/auth/v1/user", s.access_token);
  // An unknown ad: a valid session is told so (4xx, but not 401); a session that no longer exists is refused with 401.
  const fn = await status("/functions/v1/ask", s.access_token, { method: "POST", body: JSON.stringify({ submission_id: "00000000-0000-0000-0000-000000000000", question: "test" }) });
  await v.page.goto(`${base}/promotions`);
  const page = await v.page.locator("main h1").first().waitFor({ timeout: 10_000 }).then(() => new URL(v.page.url()).pathname, () => "no page");
  const renewed = await status("/auth/v1/token?grant_type=refresh_token", anon, { method: "POST", body: JSON.stringify({ refresh_token: ((await session(v.page)) ?? s).refresh_token }) });
  return { user, function: fn, page, renewed, ok: user === 200 && fn !== 401 && page === "/promotions" && renewed === 200 };
}
const left = async (v) => ({
  browser: (await session(v.page)) === null ? "no session" : "STILL SIGNED IN",
  renewed: await status("/auth/v1/token?grant_type=refresh_token", anon, { method: "POST", body: JSON.stringify({ refresh_token: v.session.refresh_token }) }),
});
const line = (o) => Object.entries(o).filter(([k]) => k !== "ok").map(([k, v]) => `${k}=${v}`).join(" ");

let failed = 0;
const report = (name, ok, detail) => {
  if (!ok) failed++;
  console.log(`${ok ? "✓" : "✗"} ${name}: ${detail}`);
};
for (const role of roles) {
  const [a, b] = await Promise.all([visitor(role), visitor(role)]);
  await a.page.getByTestId("account-menu").click();
  await a.page.getByRole("menuitem", { name: "تسجيل الخروج" }).click();
  await a.page.waitForURL((u) => u.pathname === "/");
  const gone = await left(a);
  report(`${role}: A leaves, A is signed out`, gone.browser === "no session" && gone.renewed >= 400, line(gone));
  const afterLeave = await health(b);
  report(`${role}: A leaves, B carries on`, afterLeave.ok, line(afterLeave));
  const [c, d] = await Promise.all([visitor(role, true), visitor(role)]);
  await c.page.clock.fastForward(LIMIT + 60_000);
  await c.page.waitForURL("**/login", { timeout: 15_000 }).catch(() => {});
  const ended = await left(c);
  report(`${role}: C's two hours end, C is signed out`, ended.browser === "no session" && ended.renewed >= 400, line(ended));
  const afterLimit = await health(d);
  report(`${role}: C's two hours end, D carries on`, afterLimit.ok, line(afterLimit));
  await Promise.all([a, b, c, d].map((v) => v.context.close()));
}
await browser.close();
console.log(failed ? `DEMO ISOLATION: ${failed} FAILED` : "DEMO ISOLATION OK");
process.exit(failed ? 1 : 0);
