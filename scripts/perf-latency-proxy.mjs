// QA/PERF: an HTTP/2 proxy that puts the ISOLATED stack behind production-like latency, so request waterfalls cost
// what they cost real users (the hosted database is in Sydney, 200-350 ms per round trip; on localhost a chain of
// six sequential queries looks free). HTTP/2 like the hosted gateway: HTTP/1.1 would queue at six connections.
//   node scripts/perf-latency-proxy.mjs [--rtt=330] [--edge=16] [--port=54499]
// --rtt   added to every request that reaches the project (rest, auth, functions, storage)
// --edge  added to CORS preflights (answered at the nearest edge in production, and kept for an hour), except those of
//         Edge Functions, which the function itself answers: a full round trip each time (measured live 2026-12-24)
// Refuses any upstream other than the isolated stack. Self-signed certificate, kept in .iso/ (git-ignored).
import http2 from "node:http2";
import http from "node:http";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";

const opt = (k, d) => Number(process.argv.find((a) => a.startsWith(`--${k}=`))?.split("=")[1] ?? d);
const RTT = opt("rtt", 330);
const EDGE = opt("edge", 16);
const PORT = opt("port", 54499);
const UPSTREAM = { host: "127.0.0.1", port: 54421 }; // the isolated stack, never configurable to anything else

const dir = ".iso/perf-cert";
if (!existsSync(`${dir}/cert.pem`)) {
  mkdirSync(dir, { recursive: true });
  execFileSync(
    "openssl",
    ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "365", "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost", "-keyout", `${dir}/key.pem`, "-out", `${dir}/cert.pem`],
    { stdio: "ignore", env: { ...process.env, MSYS_NO_PATHCONV: "1" } },
  );
}
const agent = new http.Agent({ keepAlive: true, maxSockets: 64 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const HOP = new Set(["connection", "keep-alive", "transfer-encoding", "upgrade", "proxy-connection", "http2-settings"]);

const server = http2.createSecureServer(
  { key: readFileSync(`${dir}/key.pem`), cert: readFileSync(`${dir}/cert.pem`), allowHTTP1: true },
  async (req, res) => {
    const atEdge = req.method === "OPTIONS" && !req.url.startsWith("/functions/");
    await wait(atEdge ? EDGE : RTT);
    const headers = Object.fromEntries(Object.entries(req.headers).filter(([k]) => !k.startsWith(":") && !HOP.has(k)));
    headers.host = `${UPSTREAM.host}:${UPSTREAM.port}`;
    const up = http.request({ ...UPSTREAM, agent, method: req.method, path: req.url, headers }, (r) => {
      const h = Object.fromEntries(Object.entries(r.headers).filter(([k]) => !HOP.has(k)));
      if (atEdge) h["access-control-max-age"] = "3600"; // as the hosted gateway answers
      res.writeHead(r.statusCode, h);
      r.pipe(res);
    });
    up.on("error", (e) => {
      if (!res.headersSent) res.writeHead(502);
      res.end(String(e.message));
    });
    req.pipe(up);
  },
);
server.listen(PORT, "127.0.0.1", () => console.log(`latency proxy https://localhost:${PORT} -> 54421 (+${RTT} ms, preflight +${EDGE} ms)`));
