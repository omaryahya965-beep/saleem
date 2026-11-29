// QA: serves a production build like Vercel does (frontend/vercel.json): files as they are, prerendered
// <route>/index.html when present, every other path → spa.html. No Vite, so no cold dependency optimisation
// (notes/qa.md QA-1) and no HMR reloads while other streams edit source files.
//   node scripts/qa-serve-dist.mjs <distDir> [port=4181]
// Build for the isolated stack first (keeps C: free):
//   node scripts/isolated-stack.mjs run -- node scripts/qa-build-iso.mjs D:\saleem-shots\qa2\dist-iso
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

export function serveDist(dist, port, extraHeaders = {}) {
  const types = { ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".mp4": "video/mp4", ".webm": "video/webm", ".jpg": "image/jpeg", ".webp": "image/webp", ".json": "application/json", ".txt": "text/plain", ".wasm": "application/wasm", ".html": "text/html; charset=utf-8", ".pdf": "application/pdf", ".mp3": "audio/mpeg", ".wav": "audio/wav" };
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent((req.url ?? "/").split("?")[0]);
    let file = path.join(dist, url);
    if (!file.startsWith(dist)) return res.writeHead(400).end();
    if (!(fs.existsSync(file) && fs.statSync(file).isFile())) {
      const pre = path.join(dist, url, "index.html");
      file = fs.existsSync(pre) ? pre : fs.existsSync(path.join(dist, "spa.html")) ? path.join(dist, "spa.html") : path.join(dist, "index.html");
    }
    const headers = { "Content-Type": types[path.extname(file)] ?? "application/octet-stream", "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY" };
    if (file.endsWith(".html")) Object.assign(headers, extraHeaders, { "Cache-Control": "no-cache" });
    const size = fs.statSync(file).size;
    const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? "");
    if (range) {
      const start = Number(range[1]);
      const end = range[2] ? Number(range[2]) : size - 1;
      res.writeHead(206, { ...headers, "Content-Range": `bytes ${start}-${end}/${size}`, "Accept-Ranges": "bytes", "Content-Length": end - start + 1 });
      return fs.createReadStream(file, { start, end }).pipe(res);
    }
    res.writeHead(200, { ...headers, "Content-Length": size, "Accept-Ranges": "bytes" });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((r) => server.listen(port, "127.0.0.1", () => r(server)));
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, "/")}` || process.argv[1]?.endsWith("qa-serve-dist.mjs")) {
  const dist = path.resolve(process.argv[2] ?? "frontend/dist");
  const port = Number(process.argv[3] ?? 4181);
  if (!fs.existsSync(path.join(dist, "index.html"))) {
    console.error(`no build in ${dist}`);
    process.exit(2);
  }
  await serveDist(dist, port);
  console.log(`serving ${dist} on http://localhost:${port} (Ctrl+C to stop)`);
}
