#!/usr/bin/env node
// Regulatory source link checker (REG stream, D245+). Read-only: it never writes to the database or to the
// inventory files; it only writes its own report files to the paths given on the command line.
//
// Usage:
//   node scripts/check-regulatory-sources.mjs --out <dir> [--input <file.json> ...] [--db-export <file.json> ...]
//                                            [--concurrency 3] [--host-delay-ms 1500] [--timeout-ms 20000]
//                                            [--max-redirects 5] [--limit N] [--dry-run]
//
//   --input       an inventory file in the POLISH_CONTRACTS §6 format (array of {code, original_url, verified_url}).
//                 Default: every docs/transformation/regsrc/*.json.
//   --db-export   a JSON array of rule rows ({code, source_url, additional_citations?}), e.g. from
//                 `psql -Atc "select json_agg(r) from (select code, source_url, additional_citations from rules) r"`.
//   --out         directory for regsrc-links.json (machine readable) and regsrc-links.md (summary).
//   --dry-run     collect and dedupe URLs, run the static safety checks, make no network request.
//
// Safety: http/https only; no credentials in URLs; host names such as localhost/*.internal are refused; every
// connection resolves DNS itself and refuses private, loopback, link-local, CGNAT, multicast, documentation and
// cloud-metadata addresses at connect time (so a DNS answer cannot change between the check and the request);
// redirects are followed manually (cap --max-redirects) and every hop is re-validated. At most --concurrency
// requests run at once (capped at 3) and at most one per host, with --host-delay-ms between requests to a host.
// No new dependencies: node:http/https/dns only.

import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import https from "node:https";
import dns from "node:dns";
import net from "node:net";
import { fileURLToPath, pathToFileURL } from "node:url";

// ---------------------------------------------------------------------------------------------------------------
// Pure helpers (exported for backend/tests/regsrc-link-checker.test.ts)
// ---------------------------------------------------------------------------------------------------------------

function ipv4ToInt(ip) {
  const p = ip.split(".").map(Number);
  return ((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3];
}

const V4_BLOCKED = [
  ["0.0.0.0", 8], // "this" network
  ["10.0.0.0", 8], // private
  ["100.64.0.0", 10], // carrier-grade NAT
  ["127.0.0.0", 8], // loopback
  ["169.254.0.0", 16], // link-local, incl. cloud metadata 169.254.169.254
  ["172.16.0.0", 12], // private
  ["192.0.0.0", 24], // IETF protocol assignments
  ["192.0.2.0", 24], // documentation
  ["192.88.99.0", 24], // 6to4 relay
  ["192.168.0.0", 16], // private
  ["198.18.0.0", 15], // benchmarking
  ["198.51.100.0", 24], // documentation
  ["203.0.113.0", 24], // documentation
  ["224.0.0.0", 4], // multicast
  ["240.0.0.0", 4], // reserved, broadcast
];

function v4Blocked(ip) {
  const n = ipv4ToInt(ip);
  return V4_BLOCKED.some(([base, bits]) => {
    const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
    return (n & mask) >>> 0 === (ipv4ToInt(base) & mask) >>> 0;
  });
}

/** Expand an IPv6 address to 8 groups of numbers (handles :: and an embedded IPv4 tail). */
function ipv6Groups(ip) {
  let s = ip.toLowerCase();
  const zone = s.indexOf("%");
  if (zone >= 0) s = s.slice(0, zone);
  let tail = [];
  const lastColon = s.lastIndexOf(":");
  const maybeV4 = s.slice(lastColon + 1);
  if (net.isIPv4(maybeV4)) {
    const n = ipv4ToInt(maybeV4);
    tail = [(n >>> 16) & 0xffff, n & 0xffff];
    s = s.slice(0, lastColon + 1) + "0:0"; // two placeholder groups, replaced below
  }
  const [head, rest] = s.split("::");
  const parse = (part) =>
    part
      ? part
          .split(":")
          .filter((x) => x !== "")
          .map((h) => parseInt(h, 16))
      : [];
  let groups;
  if (rest === undefined) groups = parse(head);
  else {
    const h = parse(head);
    const r = parse(rest);
    groups = [...h, ...new Array(8 - h.length - r.length).fill(0), ...r];
  }
  if (tail.length) groups = [...groups.slice(0, 6), ...tail];
  return groups;
}

/** True when an IP literal must never be contacted (private, loopback, link-local, metadata, …). */
export function isBlockedAddress(ip) {
  if (typeof ip !== "string") return true;
  if (net.isIPv4(ip)) return v4Blocked(ip);
  if (!net.isIPv6(ip)) return true; // not an IP at all: refuse
  const g = ipv6Groups(ip);
  if (g.length !== 8 || g.some((x) => Number.isNaN(x))) return true;
  const allZeroUntil = (k) => g.slice(0, k).every((x) => x === 0);
  if (allZeroUntil(8)) return true; // ::
  if (allZeroUntil(7) && g[7] === 1) return true; // ::1
  const embeddedV4 = () =>
    `${g[6] >>> 8}.${g[6] & 0xff}.${g[7] >>> 8}.${g[7] & 0xff}`;
  if (allZeroUntil(5) && g[5] === 0xffff) return v4Blocked(embeddedV4()); // ::ffff:a.b.c.d (mapped)
  if (allZeroUntil(6)) return true; // deprecated IPv4-compatible ::a.b.c.d
  if (g[0] === 0x64 && g[1] === 0xff9b) return v4Blocked(embeddedV4()); // NAT64 64:ff9b::/96
  if ((g[0] & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local (incl. fd00:ec2::254 metadata)
  if ((g[0] & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
  if ((g[0] & 0xffc0) === 0xfec0) return true; // fec0::/10 site-local (deprecated)
  if ((g[0] & 0xff00) === 0xff00) return true; // multicast
  if (g[0] === 0x2001 && g[1] === 0x0db8) return true; // documentation
  if (g[0] === 0x2002)
    return v4Blocked(
      `${g[1] >>> 8}.${g[1] & 0xff}.${g[2] >>> 8}.${g[2] & 0xff}`,
    ); // 6to4
  if (g[0] === 0x0100 && g[1] === 0 && g[2] === 0 && g[3] === 0) return true; // discard-only 100::/64
  return false;
}

const BLOCKED_HOST_SUFFIXES = [
  ".localhost",
  ".local",
  ".internal",
  ".localdomain",
  ".home.arpa",
  ".lan",
  ".corp",
];
const BLOCKED_HOSTS = new Set([
  "localhost",
  "metadata",
  "metadata.google.internal",
  "instance-data",
]);

/**
 * Static URL safety check (no DNS). Returns { ok: true, url } or { ok: false, reason }.
 * Refuses non-http(s) schemes, credentials, blocked host names, IP literals in blocked ranges, and single-label
 * host names (no dot).
 */
export function checkUrlSafety(raw) {
  let u;
  try {
    u = new URL(String(raw).trim());
  } catch {
    return { ok: false, reason: "invalid_url" };
  }
  if (u.protocol !== "http:" && u.protocol !== "https:")
    return { ok: false, reason: "scheme_not_allowed" };
  if (u.username || u.password)
    return { ok: false, reason: "credentials_in_url" };
  let host = u.hostname.toLowerCase();
  if (host.startsWith("[") && host.endsWith("]")) host = host.slice(1, -1);
  if (!host) return { ok: false, reason: "no_host" };
  if (net.isIP(host)) {
    return isBlockedAddress(host)
      ? { ok: false, reason: "blocked_address" }
      : { ok: true, url: u };
  }
  const bare = host.replace(/\.$/, "");
  if (
    BLOCKED_HOSTS.has(bare) ||
    BLOCKED_HOST_SUFFIXES.some((s) => bare.endsWith(s))
  ) {
    return { ok: false, reason: "blocked_host" };
  }
  if (!bare.includes(".")) return { ok: false, reason: "single_label_host" };
  // Numeric-looking host names that are not valid dotted quads (e.g. 2130706433, 0x7f.1) are refused: some
  // resolvers turn them into loopback addresses.
  if (/^[0-9.]+$/.test(bare) || /^0x[0-9a-f]+/i.test(bare))
    return { ok: false, reason: "blocked_address" };
  if (u.port && !["80", "443", "8080", "8443"].includes(u.port))
    return { ok: false, reason: "port_not_allowed" };
  return { ok: true, url: u };
}

/** Normalised key for de-duplication: trimmed, fragment removed, host lower-cased. */
export function normalizeUrl(raw) {
  try {
    const u = new URL(String(raw).trim());
    u.hash = "";
    return u.toString();
  } catch {
    return String(raw ?? "").trim();
  }
}

const HOMEPAGE_PATHS = new Set([
  "",
  "/",
  "/ar",
  "/en",
  "/ar-sa",
  "/en-us",
  "/home",
  "/index.html",
  "/index.htm",
  "/index.php",
  "/default.aspx",
  "/ar/default.aspx",
  "/en/default.aspx",
  "/ar/home",
  "/en/home",
  "/ar/pages/default.aspx",
  "/en/pages/default.aspx",
  "/ar-sa/pages/default.aspx",
  "/portal",
  "/wps/portal",
]);

const HOMEPAGE_TITLE_WORDS = [
  /الصفحة الرئيسية/,
  /الرئيسية$/,
  /^home\b/i,
  /\bhome ?page\b/i,
  /\|\s*home$/i,
  /^welcome to\b/i,
  /^مرحبا/,
];

/**
 * Generic-homepage heuristic: the URL path is a site root / language root / default page, or very short with
 * no query, or the page title reads like a homepage. A homepage is never evidence for a specific rule.
 */
export function isGenericHomepage(rawUrl, title = "") {
  let u;
  try {
    u = new URL(String(rawUrl));
  } catch {
    return false;
  }
  const p = decodeURIComponent(u.pathname).toLowerCase().replace(/\/+$/, "");
  if (HOMEPAGE_PATHS.has(p) || HOMEPAGE_PATHS.has(p + "/"))
    return !u.search || u.search.length < 4;
  // a one-segment path of up to 3 characters (e.g. /ar, /en, /sa) is a language/site root
  if (/^\/[a-z-]{1,5}$/.test(p) && !u.search) return true;
  const t = String(title || "").trim();
  if (
    t &&
    HOMEPAGE_TITLE_WORDS.some((re) => re.test(t)) &&
    p.split("/").filter(Boolean).length <= 2
  )
    return true;
  return false;
}

const SOFT_404_PATTERNS = [
  /\b404\b/,
  /not found/i,
  /page (?:does not|doesn't) exist/i,
  /no longer available/i,
  /غير موجود/,
  /الصفحة المطلوبة غير/,
  /لم يتم العثور/,
  /الصفحة غير متوفرة/,
  /عذرا?ً?،? (?:الصفحة|الرابط)/,
];

/** Soft-404 heuristic for a 2xx response: an error-looking title, or an error phrase in a very short body. */
export function isSoft404(title = "", bodySnippet = "") {
  const t = String(title || "");
  if (t && SOFT_404_PATTERNS.some((re) => re.test(t))) return true;
  const b = String(bodySnippet || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return (
    b.length > 0 && b.length < 600 && SOFT_404_PATTERNS.some((re) => re.test(b))
  );
}

const BOT_TITLE = [
  /just a moment/i,
  /attention required/i,
  /access denied/i,
  /request rejected/i,
  /captcha/i,
  /are you a robot/i,
  /checking your browser/i,
  /incapsula/i,
  /bot protection/i,
];

/** Bot-protection heuristic (WAF/challenge pages), independent of the HTTP status. */
export function isBotBlocked(
  status,
  headers = {},
  title = "",
  bodySnippet = "",
) {
  const h = Object.fromEntries(
    Object.entries(headers || {}).map(([k, v]) => [k.toLowerCase(), String(v)]),
  );
  if (h["cf-mitigated"]) return true;
  if (
    [403, 429, 503].includes(status) &&
    /cloudflare|akamai|incapsula|imperva|sucuri|f5|bigip/i.test(
      `${h.server ?? ""} ${h["x-cdn"] ?? ""}`,
    )
  )
    return true;
  if (BOT_TITLE.some((re) => re.test(String(title || "")))) return true;
  const b = String(bodySnippet || "");
  if (
    /The requested URL was rejected\. Please consult with your administrator/i.test(
      b,
    )
  )
    return true; // F5 ASM
  if (/_Incapsula_Resource|cf-chl-|challenge-platform/i.test(b)) return true;
  return false;
}

/** Final classification in the POLISH_CONTRACTS §6 link_status vocabulary (plus connection_error). */
export function classifyResult(r) {
  if (r.refused) return "refused_unsafe";
  if (r.error) {
    if (/ENOTFOUND|EAI_AGAIN|ENODATA/.test(r.error)) return "dns_failure";
    if (/timeout|ETIMEDOUT|UND_ERR_CONNECT_TIMEOUT/i.test(r.error))
      return "timeout";
    if (/too_many_redirects/.test(r.error)) return "server_error";
    return "connection_error";
  }
  const s = r.http_status;
  if (r.bot_blocked) return "bot_blocked";
  if (s === 404) return "broken_404";
  if (s === 410) return "gone_410";
  if (s === 403 || s === 401) return "forbidden_403";
  if (s >= 500) return "server_error";
  if (s >= 200 && s < 300) {
    if (r.soft_404) return "soft_404";
    if (r.generic_homepage) return "generic_homepage";
    return r.redirect_chain && r.redirect_chain.length ? "redirect" : "ok";
  }
  if (s === 429) return "bot_blocked";
  return "server_error";
}

/** Collect URLs from §6 inventory entries and/or DB rows. Returns Map<normalisedUrl, {url, codes:Set, roles:Set, batches:Set}>. */
export function collectUrls(sources) {
  const map = new Map();
  const add = (raw, code, role, batch) => {
    if (!raw || typeof raw !== "string" || !/^\s*\w+:/.test(raw)) return;
    const key = normalizeUrl(raw);
    if (!map.has(key))
      map.set(key, {
        url: key,
        codes: new Set(),
        roles: new Set(),
        batches: new Set(),
      });
    const e = map.get(key);
    if (code) e.codes.add(code);
    e.roles.add(role);
    if (batch) e.batches.add(batch);
  };
  for (const { batch, rows } of sources) {
    for (const r of rows || []) {
      add(r.original_url, r.code, "original", batch);
      add(r.verified_url, r.code, "verified", batch);
      add(r.source_url, r.code, "db_source_url", batch);
      const extra = Array.isArray(r.additional_citations)
        ? r.additional_citations
        : [];
      for (const c of extra)
        add(
          c && (c.url || c.source_url),
          r.code,
          "db_additional_citation",
          batch,
        );
    }
  }
  return map;
}

export function extractTitle(html) {
  const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(String(html || ""));
  if (!m) return "";
  return m[1]
    .replace(/&amp;/g, "&")
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/&[a-z]+;/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
}

// ---------------------------------------------------------------------------------------------------------------
// Network (not unit-tested; exercised by the real run)
// ---------------------------------------------------------------------------------------------------------------

/** dns lookup that refuses blocked addresses at connect time (prevents DNS rebinding between check and use). */
function safeLookup(hostname, options, callback) {
  const opts = typeof options === "function" ? {} : options || {};
  const cb = typeof options === "function" ? options : callback;
  dns.lookup(hostname, { ...opts, all: true }, (err, addresses) => {
    if (err) return cb(err);
    const list = Array.isArray(addresses)
      ? addresses
      : [{ address: addresses, family: net.isIP(addresses) }];
    const bad = list.find((a) => isBlockedAddress(a.address));
    if (bad || list.length === 0) {
      const e = new Error(`refused_unsafe_address ${hostname}`);
      e.code = "EREFUSEDUNSAFE";
      return cb(e);
    }
    if (opts.all) return cb(null, list);
    return cb(null, list[0].address, list[0].family);
  });
}

const UA =
  "Mozilla/5.0 (compatible; saleem-regsrc-checker/1.0; read-only link verification)";

function requestOnce(url, timeoutMs) {
  return new Promise((resolve) => {
    const lib = url.protocol === "https:" ? https : http;
    const started = Date.now();
    let settled = false;
    const done = (v) => {
      if (!settled) {
        settled = true;
        resolve({ ...v, elapsed_ms: Date.now() - started });
      }
    };
    const req = lib.request(
      url,
      {
        method: "GET",
        lookup: safeLookup,
        headers: {
          "user-agent": UA,
          accept:
            "text/html,application/xhtml+xml,application/pdf;q=0.9,*/*;q=0.5",
          "accept-language": "ar,en;q=0.8",
        },
        timeout: timeoutMs,
      },
      (res) => {
        const ct = String(res.headers["content-type"] || "");
        const chunks = [];
        let size = 0;
        const limit = /html|text|xml|json/i.test(ct) ? 256 * 1024 : 4096;
        res.on("data", (c) => {
          size += c.length;
          if (size <= limit) chunks.push(c);
          else res.destroy();
        });
        const finish = () =>
          done({
            status: res.statusCode,
            headers: res.headers,
            body: Buffer.concat(chunks).toString("utf8"),
            content_type: ct,
          });
        res.on("end", finish);
        res.on("close", finish);
        res.on("error", finish);
      },
    );
    req.on("timeout", () => {
      req.destroy(new Error("timeout"));
    });
    req.on("error", (e) =>
      done({ error: `${e.code || ""} ${e.message}`.trim() }),
    );
    req.end();
  });
}

const hostNext = new Map(); // host -> earliest time of next request
const hostBusy = new Map(); // host -> promise chain (one request per host at a time)

async function politely(host, delayMs, fn) {
  const prev = hostBusy.get(host) || Promise.resolve();
  let release;
  const mine = new Promise((r) => (release = r));
  hostBusy.set(
    host,
    prev.then(() => mine),
  );
  await prev;
  const wait = (hostNext.get(host) || 0) - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  try {
    return await fn();
  } finally {
    hostNext.set(host, Date.now() + delayMs);
    release();
  }
}

export async function checkUrl(
  raw,
  { timeoutMs = 20000, maxRedirects = 5, hostDelayMs = 1500 } = {},
) {
  const chain = [];
  let current = raw;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const safe = checkUrlSafety(current);
    if (!safe.ok)
      return {
        url: raw,
        refused: true,
        error: safe.reason,
        redirect_chain: chain,
        final_url: current,
      };
    const u = safe.url;
    const res = await politely(u.host, hostDelayMs, () =>
      requestOnce(u, timeoutMs),
    );
    if (res.error) {
      const refused = /EREFUSEDUNSAFE/.test(res.error);
      return {
        url: raw,
        refused,
        error: res.error,
        redirect_chain: chain,
        final_url: current,
        elapsed_ms: res.elapsed_ms,
      };
    }
    if (
      [301, 302, 303, 307, 308].includes(res.status) &&
      res.headers.location
    ) {
      let next;
      try {
        next = new URL(res.headers.location, u).toString();
      } catch {
        return {
          url: raw,
          error: "invalid_redirect_location",
          redirect_chain: chain,
          final_url: current,
        };
      }
      chain.push({ url: current, status: res.status, location: next });
      current = next;
      continue;
    }
    const title = /html/i.test(res.content_type) ? extractTitle(res.body) : "";
    const snippet = /html|text/i.test(res.content_type)
      ? res.body.slice(0, 4000)
      : "";
    const out = {
      url: raw,
      http_status: res.status,
      final_url: current,
      redirect_chain: chain,
      content_type: res.content_type,
      title,
      bot_blocked: isBotBlocked(res.status, res.headers, title, snippet),
      soft_404:
        res.status >= 200 && res.status < 300 && /html/i.test(res.content_type)
          ? isSoft404(title, snippet)
          : false,
      generic_homepage:
        isGenericHomepage(current, title) || isGenericHomepage(raw),
      redirected_to_homepage:
        chain.length > 0 &&
        !isGenericHomepage(raw) &&
        isGenericHomepage(current, title),
      elapsed_ms: res.elapsed_ms,
    };
    return out;
  }
  return {
    url: raw,
    error: "too_many_redirects",
    redirect_chain: chain,
    final_url: current,
  };
}

async function runPool(items, concurrency, worker) {
  const results = new Array(items.length);
  let i = 0;
  const lanes = Array.from(
    { length: Math.min(concurrency, items.length) },
    async () => {
      while (i < items.length) {
        const idx = i++;
        results[idx] = await worker(items[idx], idx);
      }
    },
  );
  await Promise.all(lanes);
  return results;
}

// ---------------------------------------------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------------------------------------------

function parseArgs(argv) {
  const a = {
    inputs: [],
    dbExports: [],
    out: null,
    concurrency: 3,
    hostDelayMs: 1500,
    timeoutMs: 20000,
    maxRedirects: 5,
    limit: 0,
    dryRun: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const v = () => argv[++i];
    if (k === "--input") a.inputs.push(v());
    else if (k === "--db-export") a.dbExports.push(v());
    else if (k === "--out") a.out = v();
    else if (k === "--concurrency")
      a.concurrency = Math.max(1, Math.min(3, Number(v()) || 3));
    else if (k === "--host-delay-ms")
      a.hostDelayMs = Math.max(500, Number(v()) || 1500);
    else if (k === "--timeout-ms")
      a.timeoutMs = Math.max(1000, Number(v()) || 20000);
    else if (k === "--max-redirects")
      a.maxRedirects = Math.max(0, Math.min(10, Number(v()) || 5));
    else if (k === "--limit") a.limit = Number(v()) || 0;
    else if (k === "--dry-run") a.dryRun = true;
    else if (k === "--help" || k === "-h") a.help = true;
    else throw new Error(`unknown argument ${k}`);
  }
  return a;
}

function mdEscape(s) {
  return String(s ?? "")
    .replace(/\|/g, "\\|")
    .replace(/\n/g, " ");
}

function renderMarkdown(report) {
  const lines = [];
  lines.push(`# Regulatory source link check`);
  lines.push("");
  lines.push(
    `Generated ${report.generated_at}. Inputs: ${report.inputs.join(", ")}. Read-only; no data was changed.`,
  );
  lines.push("");
  lines.push(
    `Unique URLs: **${report.totals.unique_urls}** (rules referencing them: ${report.totals.rule_codes}).`,
  );
  lines.push("");
  lines.push("| Link status | URLs |");
  lines.push("|---|---|");
  for (const [k, v] of Object.entries(report.totals.by_status).sort(
    (x, y) => y[1] - x[1],
  ))
    lines.push(`| ${k} | ${v} |`);
  lines.push("");
  lines.push(
    `Redirected (any hop): ${report.totals.redirected}. Generic homepages: ${report.totals.generic_homepage}. Soft 404: ${report.totals.soft_404}. Bot-blocked: ${report.totals.bot_blocked}.`,
  );
  lines.push("");
  lines.push(
    "| URL | Status | HTTP | Final URL | Content type | Title | Rules |",
  );
  lines.push("|---|---|---|---|---|---|---|");
  for (const r of report.results) {
    const codes =
      r.codes.length > 6
        ? `${r.codes.slice(0, 6).join(", ")} … (+${r.codes.length - 6})`
        : r.codes.join(", ");
    lines.push(
      `| ${mdEscape(r.url)} | ${r.link_status} | ${r.http_status ?? mdEscape(r.error ?? "")} | ${r.final_url && r.final_url !== r.url ? mdEscape(r.final_url) : ""} | ${mdEscape((r.content_type || "").split(";")[0])} | ${mdEscape(r.title || "")} | ${mdEscape(codes)} |`,
    );
  }
  lines.push("");
  lines.push(
    "A working link is not proof of relevance: relevance is judged per rule in the regsrc inventory.",
  );
  return lines.join("\n") + "\n";
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.out) {
    console.log(
      "usage: node scripts/check-regulatory-sources.mjs --out <dir> [--input f.json ...] [--db-export f.json ...] [--dry-run]",
    );
    process.exit(args.help ? 0 : 2);
  }
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  if (!args.inputs.length && !args.dbExports.length) {
    const dir = path.join(root, "docs/transformation/regsrc");
    args.inputs = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith(".json"))
      .map((f) => path.join(dir, f));
  }
  const sources = [];
  for (const f of args.inputs)
    sources.push({
      batch: path.basename(f, ".json"),
      rows: JSON.parse(fs.readFileSync(f, "utf8")),
    });
  for (const f of args.dbExports) {
    const rows = JSON.parse(fs.readFileSync(f, "utf8").replace(/^﻿/, "")) || [];
    sources.push({ batch: `db:${path.basename(f)}`, rows });
  }
  const map = collectUrls(sources);
  let entries = [...map.values()];
  if (args.limit > 0) entries = entries.slice(0, args.limit);
  console.error(
    `checking ${entries.length} unique URLs (concurrency ${args.concurrency}, 1 per host, ${args.hostDelayMs} ms host delay)`,
  );

  const results = await runPool(entries, args.concurrency, async (e, idx) => {
    let r;
    if (args.dryRun) {
      const s = checkUrlSafety(e.url);
      r = s.ok
        ? {
            url: e.url,
            dry_run: true,
            generic_homepage: isGenericHomepage(e.url),
          }
        : { url: e.url, refused: true, error: s.reason };
    } else {
      r = await checkUrl(e.url, args);
    }
    const link_status =
      args.dryRun && !r.refused
        ? r.generic_homepage
          ? "generic_homepage"
          : "not_checked"
        : classifyResult(r);
    console.error(`[${idx + 1}/${entries.length}] ${link_status} ${e.url}`);
    return {
      ...r,
      link_status,
      codes: [...e.codes].sort(),
      roles: [...e.roles].sort(),
      batches: [...e.batches].sort(),
    };
  });

  const by_status = {};
  for (const r of results)
    by_status[r.link_status] = (by_status[r.link_status] || 0) + 1;
  const report = {
    generated_at: new Date().toISOString(),
    tool: "scripts/check-regulatory-sources.mjs",
    inputs: [...args.inputs, ...args.dbExports].map((f) =>
      path.relative(root, path.resolve(f)).replace(/\\/g, "/"),
    ),
    options: {
      concurrency: args.concurrency,
      host_delay_ms: args.hostDelayMs,
      timeout_ms: args.timeoutMs,
      max_redirects: args.maxRedirects,
      dry_run: args.dryRun,
    },
    totals: {
      unique_urls: results.length,
      rule_codes: new Set(results.flatMap((r) => r.codes)).size,
      by_status,
      redirected: results.filter(
        (r) => r.redirect_chain && r.redirect_chain.length,
      ).length,
      generic_homepage: results.filter((r) => r.generic_homepage).length,
      soft_404: results.filter((r) => r.soft_404).length,
      bot_blocked: results.filter(
        (r) => r.bot_blocked || r.link_status === "bot_blocked",
      ).length,
    },
    results,
  };
  fs.mkdirSync(args.out, { recursive: true });
  fs.writeFileSync(
    path.join(args.out, "regsrc-links.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
  fs.writeFileSync(
    path.join(args.out, "regsrc-links.md"),
    renderMarkdown(report),
  );
  console.error(
    `wrote ${path.join(args.out, "regsrc-links.json")} and regsrc-links.md`,
  );
}

const invokedDirectly =
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (invokedDirectly) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
