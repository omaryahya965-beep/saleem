// VIDEO stream (2026-11-29): builds the video/transcription fixtures for live-verify.ts (V-cases) from the repo's
// synthetic media only (backend/tests/fixtures: TTS Saudi-dialect speech, synthesized music, a video-only clip). No
// paid API is called. Runs the APP'S OWN browser extraction (frontend/src/lib/extract.ts, bundled with esbuild) in
// Chromium on every clip, so the WAV + probe each case uses are exactly what an upload would produce.
//
// Usage (heavy: needs the lock, one browser): node backend/eval/make-video-fixtures.mjs <outDir>
// Writes <outDir>/<name>.{webm|mp4|wav} + manifest.json (per clip: extraction result, WAV seconds/peak, probe).
import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const out = path.resolve(process.argv[2] ?? "D:/saleem-shots/video/fixtures");
fs.mkdirSync(out, { recursive: true });
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const fx = (p) => path.join(root, "backend/tests/fixtures", p);

// 1. Bundle the app's extraction module (+ the probe) as an IIFE.
const entry = path.join(out, "fx-entry.ts");
fs.writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, "frontend/src/lib/extract.ts").replace(/\\/g, "/"))};\nexport { probeSpeech } from ${JSON.stringify(path.join(root, "frontend/src/lib/speech.ts").replace(/\\/g, "/"))};\n`);
const bundle = path.join(out, "fx.iife.js");
const { build } = await import("esbuild");
await build({ entryPoints: [entry], bundle: true, format: "iife", globalName: "SX", outfile: bundle, logLevel: "warning" });

const b64 = (f) => fs.readFileSync(f).toString("base64");
const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
try {
  const page = await browser.newPage();
  await page.setContent('<html dir="rtl"><body></body></html>');
  await page.addScriptTag({ content: fs.readFileSync(bundle, "utf8") });

  // 2. Derived media, made in the browser (decode → mix/scale → WAV, or MediaRecorder for containers).
  const made = await page.evaluate(async ([slim, herbal, music]) => {
    const ac = new AudioContext();
    const dec = async (b) => ac.decodeAudioData(Uint8Array.from(atob(b), (c) => c.charCodeAt(0)).buffer);
    const [S, H, Mu] = [await dec(slim), await dec(herbal), await dec(music)];
    const toB64 = async (blob) => { const u = new Uint8Array(await blob.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
    const render = async (seconds, build) => {
      const ctx = new OfflineAudioContext(1, Math.ceil(seconds * 16000), 16000);
      build(ctx);
      const r = await ctx.startRendering();
      return { wav: await toB64(SX.encodeWav(r.getChannelData(0), 16000)), probe: SX.probeSpeech(r.getChannelData(0), 16000) };
    };
    const play = (ctx, buf, { at = 0, offset = 0, dur, gain = 1, rate = 1 } = {}) => {
      const s = ctx.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate;
      const g = ctx.createGain(); g.gain.value = gain; s.connect(g).connect(ctx.destination); s.start(at, offset, dur);
    };
    const res = {};
    // Speech over continuous background music (music at -6 dB relative, looped under the whole clip).
    res["speech-music"] = await render(20, (ctx) => { play(ctx, S, { dur: 20 }); for (let t = 0; t < 20; t += Mu.duration) play(ctx, Mu, { at: t, gain: 0.5 }); });
    // Two speakers: the second TTS voice is the first voice played 22 % slower and lower (labelled synthetic).
    res["two-speakers"] = await render(22, (ctx) => { play(ctx, H, { dur: 9 }); play(ctx, S, { at: 9.5, dur: 10, rate: 0.82 }); });
    // Quiet speech: the same voice at -32 dB (a phone far from the speaker).
    res["quiet-speech"] = await render(15, (ctx) => play(ctx, S, { dur: 15, gain: 0.025 }));
    // Containers recorded with MediaRecorder: an MP4 (H.264/AAC) of the Saudi-dialect speech, and a silent WebM.
    const record = async (seconds, mime, buf, gain) => {
      const live = new AudioContext();
      const dest = live.createMediaStreamDestination();
      const g = live.createGain(); g.gain.value = gain; g.connect(dest);
      if (buf) { const s = live.createBufferSource(); s.buffer = buf; s.connect(g); s.start(); }
      else { const o = live.createOscillator(); o.connect(g); o.start(); }
      const canvas = Object.assign(document.createElement("canvas"), { width: 360, height: 640 });
      const c2 = canvas.getContext("2d");
      const stream = new MediaStream([...canvas.captureStream(15).getVideoTracks(), ...dest.stream.getAudioTracks()]);
      if (!MediaRecorder.isTypeSupported(mime)) return { unsupported: mime };
      const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 400_000 });
      const chunks = []; rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      const t0 = performance.now();
      const draw = () => { c2.fillStyle = "#1b4332"; c2.fillRect(0, 0, 360, 640); c2.fillStyle = "#fff"; c2.font = "40px sans-serif"; c2.fillText(((performance.now() - t0) / 1000).toFixed(1), 120, 320); if (rec.state === "recording") requestAnimationFrame(draw); };
      rec.start(250); draw();
      await new Promise((r) => setTimeout(r, seconds * 1000));
      rec.stop(); await new Promise((r) => (rec.onstop = r)); await live.close();
      return { data: await toB64(new Blob(chunks, { type: mime })), mime };
    };
    res["saudi-mp4"] = await record(12, "video/mp4;codecs=avc1.42E01E,mp4a.40.2", S, 1);
    if (res["saudi-mp4"].unsupported) res["saudi-mp4"] = await record(12, "video/mp4", S, 1);
    res["silent-webm"] = await record(6, "video/webm;codecs=vp8,opus", null, 0);
    return res;
  }, [b64(fx("synthetic/slimming-tea-ar.mp3")), b64(fx("synthetic/herbal-tea-fixed-ar.mp3")), b64(fx("audio/music-only-ar.webm"))]);

  for (const k of ["speech-music", "two-speakers", "quiet-speech"]) fs.writeFileSync(path.join(out, `${k}.wav`), Buffer.from(made[k].wav, "base64"));
  if (made["saudi-mp4"].data) fs.writeFileSync(path.join(out, "saudi.mp4"), Buffer.from(made["saudi-mp4"].data, "base64"));
  fs.writeFileSync(path.join(out, "silent.webm"), Buffer.from(made["silent-webm"].data, "base64"));
  // Corrupted media (Node side): a truncated WebM and random bytes named .webm.
  const slimWebm = fs.readFileSync(fx("synthetic/slimming-tea-ar.webm"));
  fs.writeFileSync(path.join(out, "truncated.webm"), slimWebm.subarray(0, Math.floor(slimWebm.length * 0.15)));
  fs.writeFileSync(path.join(out, "garbage.webm"), Buffer.from(Array.from({ length: 50_000 }, (_, i) => (i * 7919 + 13) % 251)));

  // 3. The app's extraction on every clip (what an upload would send).
  const clips = {
    "clear-speech": fx("synthetic/herbal-tea-fixed-ar.webm"),
    "saudi-dialect": fx("synthetic/slimming-tea-ar.webm"),
    "music-only": fx("audio/music-only-ar.webm"),
    "no-audio": fx("audio/no-audio-ar.webm"),
    silent: path.join(out, "silent.webm"),
    truncated: path.join(out, "truncated.webm"),
    garbage: path.join(out, "garbage.webm"),
    ...(made["saudi-mp4"].data ? { "saudi-mp4": path.join(out, "saudi.mp4") } : {}),
  };
  const manifest = { generated_at: new Date().toISOString(), mp4: made["saudi-mp4"].mime ?? made["saudi-mp4"].unsupported, clips: {} };
  for (const [name, file] of Object.entries(clips)) {
    const type = file.endsWith(".mp4") ? "video/mp4" : "video/webm";
    const r = await page.evaluate(async ([data, type, name]) => {
      const file = new File([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], name, { type });
      const t0 = performance.now();
      const x = await SX.extractAudioWithProbe(file);
      const toB64 = async (blob) => { const u = new Uint8Array(await blob.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
      return { ms: Math.round(performance.now() - t0), wav: x.wav ? await toB64(x.wav) : null, probe: x.probe };
    }, [b64(file), type, path.basename(file)]);
    if (r.wav) fs.writeFileSync(path.join(out, `${name}.extracted.wav`), Buffer.from(r.wav, "base64"));
    manifest.clips[name] = { source: path.relative(root, file).replace(/\\/g, "/"), type, bytes: fs.statSync(file).size, extract_ms: r.ms, wav: r.wav ? `${name}.extracted.wav` : null, wav_bytes: r.wav ? Buffer.from(r.wav, "base64").length : 0, probe: r.probe };
    console.log(name, r.wav ? `wav ${Buffer.from(r.wav, "base64").length} B` : "no wav", r.probe?.verdict ?? "probe null", `${r.ms} ms`);
  }
  for (const k of ["speech-music", "two-speakers", "quiet-speech"]) manifest.clips[k] = { derived: true, wav: `${k}.wav`, wav_bytes: fs.statSync(path.join(out, `${k}.wav`)).size, probe: made[k].probe };
  fs.writeFileSync(path.join(out, "manifest.json"), JSON.stringify(manifest, null, 2));
  console.log("manifest:", path.join(out, "manifest.json"));
} finally {
  await browser.close();
}
