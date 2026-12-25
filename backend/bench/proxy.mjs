// Counting latency proxy in front of the ISOLATED stack (never configurable to anything else). Adds a round trip to
// every request and records what the pipeline asks for, so "far from the database" can be compared with "next to it".
import http from "node:http";
const UP = { host: "127.0.0.1", port: 54421 };
const kind = (m, u) =>
  u.startsWith("/storage/v1/object/sign/") && m === "GET" ? "storage:frame" : u.startsWith("/storage/") ? "storage:other" :
  u.startsWith("/auth/") ? "auth" : u.startsWith("/functions/") ? "functions" : `db:${m} ${u.replace(/^\/rest\/v1\//, "").split("?")[0]}`;

export function startProxy(port, rtt = 0) {
  const state = { rtt, requests: [] };
  const agent = new http.Agent({ keepAlive: true, maxSockets: 64 });
  const server = http.createServer(async (req, res) => {
    const entry = { at: Date.now(), kind: kind(req.method, req.url), bytes: 0 };
    state.requests.push(entry);
    if (state.rtt) await new Promise((r) => setTimeout(r, state.rtt));
    const up = http.request({ ...UP, agent, method: req.method, path: req.url, headers: { ...req.headers, host: `${UP.host}:${UP.port}` } }, (r) => {
      res.writeHead(r.statusCode, r.headers);
      r.on("data", (c) => { entry.bytes += c.length; });
      r.on("end", () => { entry.end = Date.now(); });
      r.pipe(res);
    });
    up.on("error", (e) => { if (!res.headersSent) res.writeHead(502); res.end(String(e.message)); });
    req.pipe(up);
  });
  return new Promise((r) => server.listen(port, "127.0.0.1", () => r({ state, close: () => { server.closeAllConnections(); server.close(); agent.destroy(); } })));
}
