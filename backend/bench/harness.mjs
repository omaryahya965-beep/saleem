// Shared set-up of the server benchmark and the reliability cases: the isolated stack behind a counting proxy, the
// simulated provider, and one version of the analyze function (real code) served locally.
import { createClient } from "@supabase/supabase-js";
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { startMockAi } from "./mock-ai.mjs";
import { startProxy } from "./proxy.mjs";

export const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export async function startHarness({ functions = path.resolve(arg("functions", "backend/supabase/functions")), port = Number(arg("port", "54600")), scale = 1, env = {}, startAi = startMockAi, aiOptions } = {}) {
  const api = process.env.SUPABASE_LOCAL_URL ?? "";
  if (process.env.SALEEM_ISO !== "1" || !/:544\d\d$/.test(api)) throw new Error("run through scripts/isolated-stack.mjs run --");
  const fx = path.resolve(arg("fixtures", ".iso/bench/fixtures"));
  const admin = createClient(api, process.env.SUPABASE_LOCAL_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const { data: owner } = await admin.from("org_members").select("org_id, user_id").eq("role", "owner").limit(1).single();
  const { data: u } = await admin.auth.admin.getUserById(owner.user_id);
  const user = createClient(api, process.env.SUPABASE_LOCAL_ANON_KEY, { auth: { persistSession: false } });
  let token = null;
  for (let i = 0; !token && i < 8; i++) {
    // Runs started together invalidate each other's one-time link: try again.
    const link = await admin.auth.admin.generateLink({ type: "magiclink", email: u.user.email });
    const r = await user.auth.verifyOtp({ type: "magiclink", token_hash: link.data.properties.hashed_token });
    token = r.data?.session?.access_token ?? null;
    if (!token) await wait(300 + Math.random() * 900);
  }
  if (!token) throw new Error("sign-in failed");

  const ai = await startAi(port, scale, aiOptions);
  const proxy = await startProxy(port + 1, 0);
  const url = `http://127.0.0.1:${port + 2}/`;
  let log = "", deno = null;
  const startFunction = async () => {
    deno = spawn("npx", ["--yes", "deno@2", "run", "-A", "--config", `"${path.join(functions, "analyze/deno.json")}"`, "--no-lock", `"${path.resolve("backend/bench/serve-analyze.ts")}"`, `"${functions}"`, String(port + 2)], {
      shell: true, stdio: ["ignore", "pipe", "pipe"],
      env: {
        ...process.env, SUPABASE_URL: `http://127.0.0.1:${port + 1}`, GOOGLE_GEMINI_BASE_URL: `http://127.0.0.1:${port}`,
        GEMINI_API_KEY: "benchmark-not-a-key", GEMINI_MODEL: "gemini-3.6-flash", GEMINI_FALLBACK_MODEL: "gemini-3.1-flash-lite", OPENAI_API_KEY: "",
        SALEEM_TEST_PROVIDER: "", ANALYZE_RATE_LIMIT_PER_HOUR: "100000", DEMO_AI_DAILY_LIMIT: "100000", DEMO_MODE: "true", ...env,
      },
    });
    for (const s of [deno.stdout, deno.stderr]) s.on("data", (d) => { log += d; });
    for (let i = 0; !(await fetch(url, { method: "OPTIONS" }).then((r) => r.ok, () => false)); i++) {
      if (i > 240) throw new Error(`function did not start\n${log.slice(-1500)}`);
      await wait(250);
    }
  };
  const stopFunction = () => { if (deno) spawnSync("taskkill", ["/PID", String(deno.pid), "/T", "/F"], { stdio: "ignore" }); deno = null; };
  await startFunction();

  const created = [];
  const put = async (p, body, contentType) => { const { error } = await admin.storage.from("media").upload(p, body, { contentType }); if (error) throw error; return p; };
  /** Stores what an upload would and inserts the version. `original: false` leaves the original file out (still uploading). */
  async function prepare(name, { original = true, media, ...over } = {}) {
    const id = randomUUID(), folder = `${owner.user_id}/${id}`;
    const row = { id, user_id: owner.user_id, org_id: owner.org_id, title: `bench ${name}`, caption: "شاي الأعشاب الطبيعي #إعلان خصم 20%", platform: "instagram", product_category: "food", is_paid_ad: true, has_written_contract: true, ai_used: false, sha256: randomUUID() };
    let sendOriginal = async () => {};
    if (media) {
      // Files prepared elsewhere (real-ads.mjs): { file, ext, frames: dir | null, wav, s, probe }; null for a written ad.
      row.file_path = `${folder}/original.${media.ext}`;
      const image = media.ext === "jpg", mime = image ? "image/jpeg" : `video/${media.ext}`;
      const frames = image ? [["0000000.jpg", media.file]] : fs.readdirSync(media.frames).map((f) => [f, path.join(media.frames, f)]);
      await Promise.all([put(row.file_path, fs.readFileSync(media.file), mime), ...frames.map(([f, p]) => put(`${folder}/frames/${f}`, fs.readFileSync(p), "image/jpeg"))]);
      if (!image) Object.assign(row, { duration_seconds: media.s, audio_probe: media.probe, audio_path: media.wav ? await put(`${folder}/audio.wav`, fs.readFileSync(media.wav), "audio/wav") : null });
    } else if (media === null) { /* text: everything is in the row */ } else if (name === "text") Object.assign(row, { kind: "text", text_content: "شاي الأعشاب الطبيعي بطعم غني. خصم 20% لفترة محدودة. اطلب الآن من المتجر." });
    else {
      const image = name === "image";
      const meta = image ? { ext: "jpg" } : JSON.parse(fs.readFileSync(path.join(fx, `${name}.json`), "utf8"));
      const file = fs.readFileSync(image ? "backend/tests/fixtures/synthetic/frame-12s.jpg" : path.join(fx, `${name}.${meta.ext}`));
      row.file_path = `${folder}/original.${meta.ext}`;
      sendOriginal = () => put(row.file_path, file, image ? "image/jpeg" : `video/${meta.ext}`);
      if (image) { row.kind = "image"; await put(`${folder}/frames/0000000.jpg`, file, "image/jpeg"); } else {
        const dir = path.join(fx, `${name}.frames`), wav = path.join(fx, `${name}.wav`);
        await Promise.all(fs.readdirSync(dir).map((f) => put(`${folder}/frames/${f}`, fs.readFileSync(path.join(dir, f)), "image/jpeg")));
        Object.assign(row, { kind: "video", duration_seconds: meta.s, audio_probe: meta.probe, audio_path: fs.existsSync(wav) ? await put(`${folder}/audio.wav`, fs.readFileSync(wav), "audio/wav") : null });
      }
      if (original) await sendOriginal();
    }
    const { error } = await admin.from("submissions").insert({ ...row, ...over });
    if (error) throw error;
    created.push(id);
    return { id, sendOriginal };
  }
  const trigger = (id) => fetch(url, { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ submission_id: id }) });
  const status = async (id) => (await admin.from("submissions").select("status, error_message, overall_status, progress, current_step, attempts").eq("id", id).single()).data;
  async function finished(id, limit = 200_000) {
    for (const t0 = Date.now(); ; await wait(25)) {
      const s = await status(id);
      if (["done", "failed"].includes(s.status)) return s;
      if (Date.now() - t0 > limit) throw new Error("timeout");
    }
  }
  async function stop() {
    // The benchmark's own rows and files only.
    for (const id of created) for (const sub of ["", "/frames", "/evidence"]) {
      const folder = `${owner.user_id}/${id}${sub}`;
      const { data } = await admin.storage.from("media").list(folder, { limit: 200 });
      const files = (data ?? []).filter((f) => f.id).map((f) => `${folder}/${f.name}`);
      if (files.length) await admin.storage.from("media").remove(files);
    }
    if (created.length) {
      const { data: rows } = await admin.from("submissions").select("promotion_id").in("id", created);
      await admin.from("submissions").delete().in("id", created);
      const ads = [...new Set((rows ?? []).map((r) => r.promotion_id).filter(Boolean))];
      if (ads.length) await admin.from("promotions").delete().in("id", ads);
    }
    stopFunction(); ai.close(); proxy.close();
  }
  return { admin, user, ai, proxy, owner, prepare, trigger, status, finished, startFunction, stopFunction, stop, log: () => log };
}
