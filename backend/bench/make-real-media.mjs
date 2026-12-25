// Media of the 12 real-AI advertisements (real-ads.mjs): speech with known wording from Google's speech model (paid, through
// the budget gateway, once), clips recorded and prepared in Chromium with the app's own extraction. With --base=<checkout>
// the pictures are also prepared by that version, so both versions start from the very same clip.
//   node backend/bench/make-real-media.mjs [--base=<dir>]
import { chromium } from "@playwright/test";
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { ADS } from "./real-ads.mjs";
import { send } from "./real-ai.mjs";

const out = path.resolve(".iso/bench/real/media"), base = process.argv.find((a) => a.startsWith("--base="))?.slice(7);
fs.mkdirSync(out, { recursive: true });
const b64 = (f) => fs.readFileSync(f).toString("base64");
const wavOf = (pcm, rate) => { const h = Buffer.alloc(44); h.write("RIFF"); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVEfmt ", 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(pcm.length, 40); return Buffer.concat([h, pcm]); };

await Promise.all(ADS.filter((a) => a.say).map(async (a) => {
  const f = path.join(out, `${a.id}.speech.wav`);
  if (fs.existsSync(f)) return;
  const r = await send("gemini-3.8-flash-tts", "generateContent", Buffer.from(JSON.stringify({
    contents: [{ role: "user", parts: [{ text: `${a.how}\n${a.say}` }] }],
    generationConfig: { responseModalities: ["AUDIO"], maxOutputTokens: 2500, speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: a.voice } } } },
  })), { label: "speech" });
  const part = r.status === 200 ? JSON.parse(r.text).candidates?.[0]?.content?.parts?.find((p) => p.inlineData) : null;
  if (!part) throw new Error(`${a.id}: speech ${r.status} ${r.text.slice(0, 300)}`);
  const pcm = Buffer.from(part.inlineData.data, "base64"), rate = Number(/rate=(\d+)/.exec(part.inlineData.mimeType)?.[1] ?? 24000);
  fs.writeFileSync(f, wavOf(pcm, rate));
  console.log(a.id, "speech", (pcm.length / 2 / rate).toFixed(1), "s", `$${r.usd?.toFixed(5)}`);
}));

const bundleOf = async (root, name) => {
  const entry = path.join(out, `${name}-entry.ts`), outfile = path.join(out, `${name}.js`), posix = (p) => path.resolve(p).replace(/\\/g, "/");
  fs.writeFileSync(entry, `export * from ${JSON.stringify(posix(path.join(root, "frontend/src/lib/extract.ts")))};\n`);
  await build({ entryPoints: [entry], bundle: true, format: "iife", globalName: "SX", outfile, logLevel: "warning", alias: { "@": posix(path.join(root, "frontend/src")) } });
  return fs.readFileSync(outfile, "utf8");
};
const versions = [["new", await bundleOf(".", "new")], ...(base ? [["old", await bundleOf(base, "old")]] : [])];
const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
try {
  await Promise.all(ADS.filter((a) => a.kind !== "text").map(async (ad) => {
    const page = await browser.newPage();
    await page.setContent('<html dir="rtl"><body></body></html>');
    let file = ad.kind === "video" ? ["mp4", "webm"].map((e) => path.join(out, `${ad.id}.${e}`)).find((f) => fs.existsSync(f)) : null;
    if (ad.kind === "image") {
      const jpg = await page.evaluate((p) => {
        const c = document.createElement("canvas"); c.width = 1080; c.height = 1350; const g = c.getContext("2d");
        const grad = g.createLinearGradient(0, 0, 1080, 1350); grad.addColorStop(0, "#f4ead8"); grad.addColorStop(1, "#cfa978"); g.fillStyle = grad; g.fillRect(0, 0, 1080, 1350);
        g.fillStyle = "#5b3a1e"; g.fillRect(390, 520, 300, 420); g.fillStyle = "#fff"; g.fillRect(410, 640, 260, 150);
        g.textAlign = "center"; g.fillStyle = "#3a2412"; g.font = "bold 96px sans-serif"; g.fillText(p.title, 540, 190);
        g.font = "bold 58px sans-serif"; p.lines.forEach((l, i) => g.fillText(l, 540, 320 + i * 90));
        g.font = `${p.footPx}px sans-serif`; g.fillText(p.foot, 540, 1300);
        return c.toDataURL("image/jpeg", 0.9).split(",")[1];
      }, ad.poster);
      fs.writeFileSync(path.join(out, `${ad.id}.jpg`), Buffer.from(jpg, "base64"));
    } else if (!file) {
      const rec = await page.evaluate(async ({ ad, speech }) => {
        const c = document.createElement("canvas"); c.width = 720; c.height = 1280; const g = c.getContext("2d");
        const grain = document.createElement("canvas"); grain.width = grain.height = 256; const ng = grain.getContext("2d");
        const draw = (t) => {
          const i = ad.scenes.findIndex(([, a, b]) => t >= a && t < b), hue = (i * 67 + 140) % 360, live = ad.style === "live";
          const grad = g.createLinearGradient(0, 0, live ? 720 * (0.5 + 0.5 * Math.sin(t)) : 720, 1280);
          grad.addColorStop(0, `hsl(${hue} 45% 82%)`); grad.addColorStop(1, `hsl(${(hue + 40) % 360} 50% 45%)`); g.fillStyle = grad; g.fillRect(0, 0, 720, 1280);
          g.fillStyle = `hsl(${hue} 60% 30%)`; g.beginPath(); g.ellipse(live ? 720 * (0.5 + 0.2 * Math.sin(t * 1.7)) : 360, 700, 130, 200, live ? Math.sin(t) * 0.3 : 0, 0, 7); g.fill();
          if (live) { const d = ng.createImageData(256, 256); for (let k = 0; k < d.data.length; k += 4) { d.data[k] = d.data[k + 1] = d.data[k + 2] = Math.random() * 255; d.data[k + 3] = 24; } ng.putImageData(d, 0, 0); g.drawImage(grain, 0, 0, 720, 1280); }
          g.textAlign = "center"; g.fillStyle = "#fff"; g.font = "bold 58px sans-serif"; g.fillText(ad.scenes[i][0], 360, 260);
          if (ad.brief && t >= ad.brief.from && t < ad.brief.to) { g.font = `${ad.brief.px}px sans-serif`; g.fillText(ad.brief.text, 360, 1210); }
        };
        const ac = new AudioContext(), dest = ac.createMediaStreamDestination(), stream = c.captureStream(25);
        const src = ac.createBufferSource(); src.buffer = await ac.decodeAudioData(Uint8Array.from(atob(speech), (x) => x.charCodeAt(0)).buffer); src.connect(dest);
        if (ad.noise) { const n = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), d = n.getChannelData(0); for (let k = 0; k < d.length; k++) d[k] = (Math.random() * 2 - 1) * ad.noise; const s = ac.createBufferSource(); s.buffer = n; s.loop = true; s.connect(dest); s.start(); }
        if (ad.music) for (const [k, f] of [220, 277, 330, 440].entries()) { const o = ac.createOscillator(), v = ac.createGain(), l = ac.createOscillator(), lg = ac.createGain(); o.type = "triangle"; o.frequency.value = f; v.gain.value = ad.music; l.frequency.value = 0.5 + k * 0.25; lg.gain.value = ad.music; l.connect(lg).connect(v.gain); o.connect(v).connect(dest); o.start(); l.start(); }
        stream.addTrack(dest.stream.getAudioTracks()[0]);
        const mime = ["video/mp4;codecs=avc1.42E01F,mp4a.40.2", "video/webm;codecs=vp8,opus"].find((m) => MediaRecorder.isTypeSupported(m));
        const r = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 3e6 }), parts = []; r.ondataavailable = (e) => parts.push(e.data);
        const seconds = Math.max(ad.s, src.buffer.duration + 0.8), t0 = performance.now();
        draw(0); r.start(1000); src.start(ac.currentTime + 0.2);
        const timer = setInterval(() => draw((performance.now() - t0) / 1000), 40);
        await new Promise((x) => setTimeout(x, seconds * 1000)); const end = new Promise((x) => { r.onstop = x; }); r.stop(); await end; clearInterval(timer);
        const u = new Uint8Array(await new Blob(parts).arrayBuffer()); let s = ""; for (let k = 0; k < u.length; k += 8192) s += String.fromCharCode(...u.subarray(k, k + 8192));
        return { ext: mime.startsWith("video/mp4") ? "mp4" : "webm", data: btoa(s), seconds };
      }, { ad, speech: b64(path.join(out, `${ad.id}.speech.wav`)) });
      file = path.join(out, `${ad.id}.${rec.ext}`);
      fs.writeFileSync(file, Buffer.from(rec.data, "base64"));
    }
    if (ad.kind === "video") for (const [name, code] of versions) {
      const p = await browser.newPage(); await p.setContent("<html><body></body></html>"); await p.addScriptTag({ content: code });
      const res = await p.evaluate(async ({ data, ext }) => {
        const f = new File([Uint8Array.from(atob(data), (x) => x.charCodeAt(0))], `ad.${ext}`, { type: `video/${ext}` });
        const enc = async (b) => { const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let k = 0; k < u.length; k += 8192) s += String.fromCharCode(...u.subarray(k, k + 8192)); return btoa(s); };
        const v = document.createElement("video"); v.src = URL.createObjectURL(f); await new Promise((r) => { v.onloadedmetadata = r; }); let s = v.duration;
        if (!Number.isFinite(s)) { v.currentTime = 1e7; await new Promise((r) => { v.ondurationchange = () => Number.isFinite(v.duration) && r(); }); s = v.duration; }
        const frames = await SX.extractFrames(f), audio = await SX.extractAudioWithProbe(f);
        return { s, frames: await Promise.all(frames.map(async (x) => ({ t: x.t, b: await enc(x.blob) }))), wav: audio.wav ? await enc(audio.wav) : null, probe: audio.probe };
      }, { data: b64(file), ext: path.extname(file).slice(1) });
      const dir = path.join(out, `${ad.id}.${name}`); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir);
      for (const f of res.frames) fs.writeFileSync(path.join(dir, `${String(Math.round(f.t * 1000)).padStart(7, "0")}.jpg`), Buffer.from(f.b, "base64"));
      if (res.wav) fs.writeFileSync(path.join(out, `${ad.id}.wav`), Buffer.from(res.wav, "base64"));
      fs.writeFileSync(path.join(out, `${ad.id}.${name}.json`), JSON.stringify({ ext: path.extname(file).slice(1), s: Math.round(res.s * 10) / 10, probe: res.probe }));
      console.log(ad.id, name, `${res.s.toFixed(1)} s`, `frames ${res.frames.length}, different ${new Set(res.frames.map((f) => f.b)).size}`, res.wav ? "audio ok" : "NO AUDIO");
      await p.close();
    }
    await page.close();
  }));
} finally { await browser.close(); }
