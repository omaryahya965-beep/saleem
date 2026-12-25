// Benchmark media (Round 4): synthetic advertisements only, drawn and recorded in Chromium. No customer content, no
// provider call. Speech comes from the repo's synthetic Saudi-dialect voice (backend/tests/fixtures/synthetic).
//   node backend/bench/make-fixtures.mjs [outDir=.iso/bench/fixtures]
// Per clip: <name>.<ext> (the upload), <name>.frames/<ms>.jpg + <name>.wav + <name>.json (what the app's own browser
// extraction makes of it), so the server benchmark sends exactly what an upload would.
import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const out = path.resolve(process.argv[2] ?? path.join(root, ".iso/bench/fixtures"));
fs.mkdirSync(out, { recursive: true });
const posix = (p) => p.replace(/\\/g, "/");

/** style: "slides" = static graphics that change every few seconds; "live" = every frame differs (camera-like). */
export const CLIPS = [
  { name: "v05-480-slides", s: 5, w: 480, h: 854, style: "slides", mbps: 1.5, speech: true },
  { name: "v10-720-live", s: 10, w: 720, h: 1280, style: "live", mbps: 4, speech: true },
  { name: "v15-720-slides", s: 15, w: 720, h: 1280, style: "slides", mbps: 3, speech: true },
  { name: "v30-1080-live", s: 30, w: 1080, h: 1920, style: "live", mbps: 6, speech: true },
  { name: "v60-720-live", s: 60, w: 720, h: 1280, style: "live", mbps: 3, speech: true },
  { name: "v60-720-slides", s: 60, w: 1280, h: 720, style: "slides", mbps: 2.5, speech: true },
  { name: "v15-720-silent", s: 15, w: 720, h: 1280, style: "live", mbps: 3, speech: false },
];

const bundle = path.join(out, "fx.iife.js");
const entry = path.join(out, "fx-entry.ts");
fs.writeFileSync(entry, `export * from ${JSON.stringify(posix(path.join(root, "frontend/src/lib/extract.ts")))};\n`);
const { build } = await import("esbuild");
await build({ entryPoints: [entry], bundle: true, format: "iife", globalName: "SX", outfile: bundle, logLevel: "warning", alias: { "@": posix(path.join(root, "frontend/src")) } });
const speech = fs.readFileSync(path.join(root, "backend/tests/fixtures/synthetic/slimming-tea-ar.mp3")).toString("base64");

const only = process.argv[3] && process.argv[3] !== "--extract" ? process.argv[3].split(",") : null;
const reuse = process.argv.includes("--extract"); // extraction only, from the clips already recorded
const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
try {
  await Promise.all(CLIPS.filter((c) => !only || only.includes(c.name)).map(async (clip) => {
    const page = await browser.newPage();
    page.setDefaultTimeout(240_000);
    await page.setContent('<html dir="rtl"><body></body></html>');
    await page.addScriptTag({ content: fs.readFileSync(bundle, "utf8") });
    const old = reuse ? ["mp4", "webm"].map((e) => path.join(out, `${clip.name}.${e}`)).find((f) => fs.existsSync(f)) : null;
    const recorded = old ? { ext: path.extname(old).slice(1), data: fs.readFileSync(old).toString("base64") } : null;
    const res = await page.evaluate(async ({ clip, speech, recorded }) => {
      const toB64 = async (blob) => { const u = new Uint8Array(await blob.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
      const finish = async (file, ext) => {
        const a0 = performance.now(); const frames = await SX.extractFrames(file); const a1 = performance.now();
        const audio = await SX.extractAudioWithProbe(file); const a2 = performance.now();
        return {
          ext, video: await toB64(file), wav: audio.wav ? await toB64(audio.wav) : null, probe: audio.probe,
          frames: await Promise.all(frames.map(async (f) => ({ t: f.t, b: await toB64(f.blob) }))), extract_ms: { frames: a1 - a0, audio: a2 - a1 },
        };
      };
      if (recorded) return finish(new File([Uint8Array.from(atob(recorded.data), (x) => x.charCodeAt(0))], `${clip.name}.${recorded.ext}`, { type: `video/${recorded.ext}` }), recorded.ext);
      const c = document.createElement("canvas"); c.width = clip.w; c.height = clip.h;
      const g = c.getContext("2d");
      const k = Math.min(clip.w, clip.h) / 480;
      const SCENES = ["شاي الأعشاب الطبيعي", "طعم غني وتغليف جديد", "خصم 20% لفترة محدودة", "اطلب الآن من المتجر", "توصيل خلال يومين"];
      const noise = document.createElement("canvas"); noise.width = noise.height = 256;
      const ng = noise.getContext("2d");
      const draw = (t) => {
        const scene = Math.floor(t / 3), hue = (scene * 67 + 140) % 360;
        const live = clip.style === "live";
        const grad = g.createLinearGradient(0, 0, live ? clip.w * (0.5 + 0.5 * Math.sin(t)) : clip.w, clip.h);
        grad.addColorStop(0, `hsl(${hue} 45% 82%)`); grad.addColorStop(1, `hsl(${(hue + 40) % 360} 50% 55%)`);
        g.fillStyle = grad; g.fillRect(0, 0, clip.w, clip.h);
        g.fillStyle = `hsl(${hue} 60% 30%)`;
        const x = live ? clip.w * (0.5 + 0.25 * Math.sin(t * 1.7)) : clip.w / 2;
        g.beginPath(); g.ellipse(x, clip.h * 0.55, 90 * k, 140 * k, live ? Math.sin(t) * 0.3 : 0, 0, 7); g.fill();
        if (live) {
          const d = ng.createImageData(256, 256);
          for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 26; }
          ng.putImageData(d, 0, 0); g.drawImage(noise, 0, 0, clip.w, clip.h);
        }
        g.textAlign = "center"; g.fillStyle = "#fff"; g.font = `bold ${40 * k}px sans-serif`;
        g.fillText(SCENES[scene % SCENES.length], clip.w / 2, clip.h * 0.2);
        // A brief small disclaimer: on screen for 1.2 s only, inside the second scene.
        if (t > 3.6 && t < 4.8) { g.font = `${15 * k}px sans-serif`; g.fillText("* تطبق الشروط والأحكام. الترخيص رقم 1234567", clip.w / 2, clip.h * 0.95); }
      };
      const ac = new AudioContext();
      const dest = ac.createMediaStreamDestination();
      const stream = c.captureStream(25);
      if (clip.speech) {
        const buf = await ac.decodeAudioData(Uint8Array.from(atob(speech), (x) => x.charCodeAt(0)).buffer);
        const src = ac.createBufferSource(); src.buffer = buf; src.loop = true; src.connect(dest); src.start();
        stream.addTrack(dest.stream.getAudioTracks()[0]);
      }
      const mime = ["video/mp4;codecs=avc1.42E01F,mp4a.40.2", "video/webm;codecs=vp8,opus"].find((m) => MediaRecorder.isTypeSupported(m));
      const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: clip.mbps * 1e6 });
      const parts = []; rec.ondataavailable = (e) => parts.push(e.data);
      const t0 = performance.now();
      draw(0); rec.start(1000);
      const timer = setInterval(() => draw((performance.now() - t0) / 1000), 40);
      await new Promise((r) => setTimeout(r, clip.s * 1000));
      const stopped = new Promise((r) => { rec.onstop = r; }); rec.stop(); await stopped; clearInterval(timer);
      const type = mime.split(";")[0], ext = type === "video/mp4" ? "mp4" : "webm";
      const file = new File([new Blob(parts, { type })], `${clip.name}.${ext}`, { type });
      return finish(file, ext);
    }, { clip, speech, recorded });
    const dir = path.join(out, `${clip.name}.frames`);
    fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir);
    let bytes = 0;
    for (const f of res.frames) { const b = Buffer.from(f.b, "base64"); bytes += b.length; fs.writeFileSync(path.join(dir, `${String(Math.round(f.t * 1000)).padStart(7, "0")}.jpg`), b); }
    const video = Buffer.from(res.video, "base64");
    fs.writeFileSync(path.join(out, `${clip.name}.${res.ext}`), video);
    if (res.wav) fs.writeFileSync(path.join(out, `${clip.name}.wav`), Buffer.from(res.wav, "base64"));
    const meta = { ...clip, ext: res.ext, bytes: video.length, frames: res.frames.length, pictures: new Set(res.frames.map((f) => f.b)).size, frame_bytes: bytes, wav_bytes: res.wav ? Buffer.from(res.wav, "base64").length : 0, probe: res.probe };
    fs.writeFileSync(path.join(out, `${clip.name}.json`), JSON.stringify(meta, null, 1));
    console.log(JSON.stringify({ name: clip.name, ext: res.ext, mb: +(video.length / 1048576).toFixed(1), frames: meta.frames, pictures: meta.pictures, frames_mb: +(bytes / 1048576).toFixed(1), extract_ms: res.extract_ms }));
    await page.close();
  }));
} finally { await browser.close(); }
