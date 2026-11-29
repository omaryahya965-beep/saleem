// QA black-box security probe against the ISOLATED stack only (never the dev or hosted project).
//   node scripts/isolated-stack.mjs run -- node scripts/qa-security-probe.mjs
// Signs in through the real demo-login broker (at most 4 sessions: viewer, owner, two per-session individuals) and
// tries what a visitor or a low-privilege member should never be able to do. Every probe prints PASS/FAIL; exit 1 on
// any FAIL. It writes only to the disposable isolated database (a probe that unexpectedly succeeds is reported).
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_LOCAL_URL ?? "";
const anon = process.env.SUPABASE_LOCAL_ANON_KEY ?? "";
if (process.env.SALEEM_ISO !== "1" || !/^http:\/\/(127\.0\.0\.1|localhost):544\d\d\/?$/.test(url) || !anon) {
  console.error("qa-security-probe: run through `node scripts/isolated-stack.mjs run -- node scripts/qa-security-probe.mjs`");
  process.exit(2);
}
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const client = () => createClient(url, anon, opts);
let failed = 0;
const results = [];
let inconclusive = 0;
function check(name, ok, detail = "") {
  // A refusal caused by a wrong probe (unknown column/function) proves nothing: reported, not counted as a pass.
  if (ok && /does not exist|Could not find|schema cache|PGRST20[0-9]|null value in column|invalid input syntax/i.test(detail)) {
    inconclusive++;
    console.log(`????  ${name}  (probe needs fixing: ${detail})`);
    return;
  }
  results.push({ name, ok });
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
}
const denied = (r) => Boolean(r.error) || (Array.isArray(r.data) && r.data.length === 0) || r.data === null;
const msg = (r) => r.error?.message ?? (Array.isArray(r.data) ? `${r.data.length} rows` : JSON.stringify(r.data)?.slice(0, 80));

async function persona(persona) {
  const res = await fetch(`${url}/functions/v1/demo-login`, {
    method: "POST",
    headers: { apikey: anon, Authorization: `Bearer ${anon}`, "content-type": "application/json" },
    body: JSON.stringify({ persona }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.token_hash) throw new Error(`demo-login ${persona}: ${res.status} ${JSON.stringify(body)}`);
  const db = client();
  const { data, error } = await db.auth.verifyOtp({ type: "magiclink", token_hash: body.token_hash });
  if (error || !data.user) throw new Error(`verifyOtp ${persona}: ${error?.message}`);
  return { db, user: data.user, token: data.session.access_token };
}

// ---- 1. Anonymous visitor ---------------------------------------------------------------------------------------
{
  const db = client();
  const ir = await db.from("internal_rules").select("id, code").limit(5);
  check("anon cannot read company rules (internal_rules)", denied(ir), msg(ir));
  const irv = await db.from("internal_rule_versions").select("*").limit(5);
  check("anon cannot read company rule versions", denied(irv), msg(irv));
  const int = await db.from("rules").select("code").ilike("code", "INT-%").limit(5);
  check("anon sees no INT-* code in the public rules table", denied(int), msg(int));
  const subs = await db.from("submissions").select("id, is_demo").eq("is_demo", false).limit(5);
  check("anon cannot read non-demo submissions", denied(subs), msg(subs));
  const orgs = await db.from("organizations").select("id").limit(5);
  check("anon cannot list organisations", denied(orgs), msg(orgs));
  const media = await db.storage.from("media").list("", { limit: 5 });
  check("anon cannot list the media bucket", denied(media), msg(media));
  const usage = await db.from("ai_usage").select("id").limit(1);
  check("anon cannot read ai_usage", denied(usage), msg(usage));
  const subsT = await db.from("subscriptions").select("id").limit(1);
  check("anon cannot read subscriptions", denied(subsT), msg(subsT));
  const res = await db.rpc("ai_reserve", { _capability: "analysis", _user: "00000000-0000-0000-0000-000000000001", _org: null, _ref: null, _units: 1, _demo_daily_cap: 1000000, _hourly_cap: 1000000 });
  check("anon cannot call ai_reserve", Boolean(res.error), msg(res));
  const sh = await db.rpc("get_shared_report", { _token: "not-a-token" });
  check("invalid share token answers {valid:false} (no data)", sh.data?.valid === false && Object.keys(sh.data).length === 1, msg(sh));
  // Edge Functions that must reject callers without a valid session / cron secret.
  for (const fn of ["cleanup-media", "webhooks-deliver", "review-notify", "diagnostics", "internal-rules-draft", "account", "analyze", "fix", "studio", "ask"]) {
    const r = await fetch(`${url}/functions/v1/${fn}`, {
      method: "POST",
      headers: { apikey: anon, Authorization: `Bearer ${anon}`, "content-type": "application/json" },
      body: "{}",
    });
    await r.body?.cancel();
    check(`edge ${fn}: anon key alone is refused`, r.status >= 400 && r.status !== 500, `HTTP ${r.status}`);
  }
  const api = await fetch(`${url}/functions/v1/api/promotions`, { headers: { apikey: anon, Authorization: `Bearer ${anon}` } });
  await api.body?.cancel();
  check("edge api: no slm_ key is refused", api.status === 401, `HTTP ${api.status}`);
  const bad = await fetch(`${url}/functions/v1/demo-login`, {
    method: "POST",
    headers: { apikey: anon, Authorization: `Bearer ${anon}`, "content-type": "application/json" },
    body: JSON.stringify({ persona: "platform_admin" }),
  });
  await bad.body?.cancel();
  check("demo-login refuses unknown personas", bad.status === 400, `HTTP ${bad.status}`);
}

// ---- 2. Viewer persona: read-only, cannot change identity ---------------------------------------------------------
const viewer = await persona("viewer");
{
  const { db, user } = viewer;
  const m = await db.from("org_members").select("org_id, role").eq("user_id", user.id);
  const org = m.data?.[0]?.org_id;
  check("viewer is a member with role viewer", m.data?.[0]?.role === "viewer", msg(m));
  const pw = await db.auth.updateUser({ password: `Qa-${crypto.randomUUID()}` });
  check("viewer cannot set a password on the demo account", Boolean(pw.error), pw.error?.message ?? "password accepted");
  const em = await db.auth.updateUser({ email: `qa-${Date.now()}@example.com` });
  check("viewer cannot change the demo account email", Boolean(em.error), em.error?.message ?? "email change accepted");
  const md = await db.auth.updateUser({ data: { display_name: "QA tamper" } });
  check("viewer cannot change the demo account metadata", Boolean(md.error), md.error?.message ?? "metadata accepted");
  const pr = await db.from("profiles").update({ display_name: "QA tamper" }).eq("id", user.id).select("id");
  check("viewer cannot rename the demo profile", denied(pr), msg(pr));
  const role = await db.rpc("set_org_member_role", { _org: org, _user: user.id, _role: "owner" });
  check("viewer cannot promote itself", Boolean(role.error), msg(role));
  const inv = await db.rpc("create_org_invite", { _org: org, _email: "qa-invite@example.com", _role: "admin" });
  check("viewer cannot invite members", Boolean(inv.error), msg(inv));
  const sub = await db.from("submissions").insert({ user_id: user.id, org_id: org, kind: "text", caption: "qa", platform: "x", product_category: "other", title: "qa-viewer" }).select("id");
  check("viewer cannot create an advertisement", denied(sub), msg(sub));
  const promo = await db.from("promotions").insert({ org_id: org, title: "qa-viewer" }).select("id");
  check("viewer cannot create a promotion", denied(promo), msg(promo));
  const ir = await db.from("internal_rules").insert({ org_id: org, code: "INT-QA-01", title: "qa", body: "qa" }).select("id");
  check("viewer cannot write company rules", denied(ir), msg(ir));
  const ck = await db.rpc("simulate_checkout", { _plan: "business", _interval: "month", _org: org });
  check("viewer cannot change the organisation plan", Boolean(ck.error), msg(ck));
  const subUpd = await db.from("subscriptions").update({ plan_id: "enterprise" }).eq("org_id", org).select("id");
  check("viewer cannot write subscriptions directly", denied(subUpd), msg(subUpd));
  const hook = await db.from("webhook_endpoints").insert({ org_id: org, url: "https://169.254.169.254/latest", events: ["review.submitted"] }).select("id");
  check("viewer cannot add webhooks", denied(hook), msg(hook));
  const del = await db.functions.invoke("account", { body: { action: "delete" } });
  check("viewer cannot delete the demo account", Boolean(del.error), del.error?.message ?? JSON.stringify(del.data));
}

// ---- 3. Owner persona: highest sandbox role, still cannot alter identity or escape the sandbox ----------------------
const owner = await persona("owner");
{
  const { db, user } = owner;
  const pw = await db.auth.updateUser({ password: `Qa-${crypto.randomUUID()}` });
  check("owner cannot set a password on the demo account", Boolean(pw.error), pw.error?.message ?? "password accepted");
  const em = await db.auth.updateUser({ email: `qa-${Date.now()}@example.com` });
  check("owner cannot change the demo account email", Boolean(em.error), em.error?.message ?? "email change accepted");
  const m = await db.from("org_members").select("org_id").eq("user_id", user.id);
  const org = m.data?.[0]?.org_id;
  const members = await db.from("org_members").select("user_id, role").eq("org_id", org);
  const other = members.data?.find((x) => x.role === "viewer");
  if (other) {
    const demote = await db.rpc("remove_org_member", { _org: org, _user: other.user_id });
    check("owner cannot remove demo personas from the sandbox", Boolean(demote.error), msg(demote));
  }
  const res = await db.rpc("ai_reserve", { _capability: "analysis", _user: "00000000-0000-0000-0000-000000000001", _org: null, _ref: null, _units: 1, _demo_daily_cap: 1000000, _hourly_cap: 1000000 });
  check("authenticated user cannot call ai_reserve", Boolean(res.error), msg(res));
  const settle = await db.rpc("ai_settle", { _usage_id: 1, _status: "released", _provider: null, _model: null, _attempts: 0, _fallback: false, _failure: null, _duration_ms: 0, _tokens: {}, _cost_usd: 0, _trace: [] });
  check("authenticated user cannot call ai_settle", Boolean(settle.error), msg(settle));
  const usage = await db.from("ai_usage").insert({ capability: "analysis", user_id: user.id, units: -100 }).select("id");
  check("authenticated user cannot write ai_usage (refund itself)", denied(usage), msg(usage));
  const hook = await db.from("webhook_endpoints").insert({ org_id: org, url: "http://169.254.169.254/latest/meta-data", events: ["review.submitted"] }).select("id");
  check("owner cannot register a private/HTTP webhook destination", denied(hook), msg(hook));
  if (hook.data?.length) await db.from("webhook_endpoints").delete().eq("id", hook.data[0].id);
}

// ---- 4. Two per-session individuals: cross-user isolation ---------------------------------------------------------
const A = await persona("individual");
const B = await persona("individual");
{
  check("each individual demo session is its own account", A.user.id !== B.user.id);
  const sid = crypto.randomUUID();
  const path = `${A.user.id}/${sid}/original.jpg`;
  const up = await A.db.storage.from("media").upload(path, new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: "image/jpeg" }));
  check("individual A can upload into its own folder", !up.error, up.error?.message);
  const dl = await B.db.storage.from("media").download(path);
  check("individual B cannot download A's media", !dl.data, dl.error?.message ?? "downloaded");
  const sg = await B.db.storage.from("media").createSignedUrl(path, 60);
  check("individual B cannot sign A's media URL", !sg.data, sg.error?.message ?? "signed");
  const ls = await B.db.storage.from("media").list(A.user.id);
  check("individual B cannot list A's folder", (ls.data ?? []).length === 0, msg(ls));
  const ow = await B.db.storage.from("media").upload(path, new Blob(["x"]), { upsert: true });
  check("individual B cannot overwrite A's media", Boolean(ow.error), ow.error?.message ?? "overwritten");
  const aSubs = await A.db.from("submissions").select("id").limit(50);
  const bSees = await B.db.from("submissions").select("id").in("id", (aSubs.data ?? []).map((s) => s.id));
  check("individual B sees none of A's sample advertisements", (aSubs.data ?? []).length > 0 && (bSees.data ?? []).length === 0, `A has ${aSubs.data?.length}, B sees ${bSees.data?.length}`);
  const viewerOrgSubs = await A.db.from("submissions").select("id").not("org_id", "is", null).limit(5);
  check("individual A sees no organisation advertisements", denied(viewerOrgSubs), msg(viewerOrgSubs));
  const ws = await A.db.from("personal_workspaces").select("*").eq("user_id", A.user.id).maybeSingle();
  const forge = await A.db.from("personal_workspaces").update({ is_demo: false, expires_at: null }).eq("user_id", A.user.id).select("user_id");
  check("individual cannot clear its demo flag or expiry", denied(forge), msg(forge));
  const plan = await A.db.from("profiles").update({ plan_id: "pro" }).eq("id", A.user.id).select("id");
  check("individual cannot write profiles.plan_id directly", denied(plan), msg(plan));
  const subIns = await A.db.from("subscriptions").insert({ user_id: A.user.id, plan_id: "pro", status: "active", interval: "month" }).select("id");
  check("individual cannot insert a subscription directly", denied(subIns), msg(subIns));
  const ck = await A.db.rpc("simulate_checkout", { _plan: "business", _interval: "month" });
  check("individual cannot buy a business plan for a personal workspace", Boolean(ck.error), msg(ck));
  if (ws.data) console.log(`      (A workspace: demo=${ws.data.is_demo})`);
  await A.db.storage.from("media").remove([path]);
}

console.log(`\n${results.length - failed}/${results.length} probes passed, ${inconclusive} inconclusive`);
process.exit(failed ? 1 : 0);
