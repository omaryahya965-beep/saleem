#!/usr/bin/env node
// Regulatory source link checker (REG stream, D245+). Read-only: it never writes to the database or to the
// inventory files; it only writes its own report files to the paths given on the command line.
//
// Usage:
//   node scripts/check-regulatory-sources.mjs emit-migration [--out <file.sql>] [--input <file.json> ...]
//     (generates backend/supabase/migrations/20261130130000_v2_rule_source_data.sql from the inventory; see below)
//   node scripts/check-regulatory-sources.mjs emit-report [--out <file.md>]
//     (generates docs/saleem-v2/legal/SALEEM_REGULATORY_SOURCE_VERIFICATION.md from the inventory and the recorded link check)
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
  /^access denied$/i, // Akamai edge block (a CMS "Access denied | Site" page is a real 403)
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
  // F5/WAF "support ID" pages served with HTTP 200 in place of the requested document
  if (
    /please provide us with the request details by sending the following ID|your support ID is/i.test(
      b,
    )
  )
    return true;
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
    // e.g. UNABLE_TO_VERIFY_LEAF_SIGNATURE: the server omits its intermediate certificate (browsers fetch it via
    // AIA, Node does not). Not proof the document is gone; reported separately.
    if (/CERT|SIGNATURE|SSL|TLS|self.signed/i.test(r.error)) return "tls_error";
    return "connection_error";
  }
  const s = r.http_status;
  if (r.bot_blocked) return "bot_blocked";
  if (s === 404) return "broken_404";
  if (s === 410) return "gone_410";
  if (s === 403 || s === 401) return "forbidden_403";
  if (s >= 500) return "server_error";
  if (s >= 200 && s < 300) {
    if (r.soft_404 || r.content_mismatch) return "soft_404";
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
      bot_blocked: isBotBlocked(
        res.status,
        res.headers,
        title,
        /html|text/i.test(res.content_type) ? res.body : "",
      ),
      soft_404:
        res.status >= 200 && res.status < 300 && /html/i.test(res.content_type)
          ? isSoft404(title, snippet)
          : false,
      generic_homepage:
        isGenericHomepage(current, title) || isGenericHomepage(raw),
      // a .pdf URL answered with an HTML page (error/landing page in place of the document)
      content_mismatch:
        /.pdf$/i.test(new URL(current).pathname) &&
        /html/i.test(res.content_type),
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
      soft_404: results.filter((r) => r.link_status === "soft_404").length,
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

// ---------------------------------------------------------------------------------------------------------------
// emit-migration: generate backend/supabase/migrations/20261130130000_v2_rule_source_data.sql from the inventory
//   node scripts/check-regulatory-sources.mjs emit-migration [--out <file.sql>] [--input <file.json> ...]
// The SQL embeds the inventory as one jsonb literal and applies it through an idempotent function, so seed.sql can
// call it again after it publishes the seeded creator rules on a fresh install.
// ---------------------------------------------------------------------------------------------------------------

export const VERIFIED_ON = "2026-11-29";

// Version / issue of each verified document, as recorded by the researchers who opened it (regsrc notes).
export const SOURCE_VERSIONS = {
  "https://www.sfda.gov.sa/sites/default/files/2024-03/FOODFEEDPISTCIDE.pdf": {
    version: "الإصدار 5 (OPS-G-009-V5-240118)",
  },
  "https://www.sfda.gov.sa/sites/default/files/2026-11/DREG612026.pdf": {
    version: "الإصدار 7.0 (2026-01-06)",
  },
  "https://www.sfda.gov.sa/sites/default/files/2026-11/SFDA-Cosmatic5.pdf": {
    version: "الإصدار 5 (2024-12-15)",
  },
  "https://www.sfda.gov.sa/sites/default/files/2026-07/MDS-REQ%208_Ar_V4.pdf": {
    version: "MDS-REQ 8، الإصدار 4.0 (2026-07-20)",
  },
  "https://cma.gov.sa/RulesRegulations/Regulations/Documents/the_Capital_Market_Institutions_Regulations-ar.pdf": {
    version: "معدلة بقرار مجلس الهيئة 2-3-2026 وتاريخ 1447/07/18هـ (2026-01-07)",
    source_date: "2026-01-07",
  },
  "https://rulebook.sama.gov.sa/ar/node/1727": {
    version: "تعميم 44064343 وتاريخ 1444/08/13هـ (2023-03-05)، الإصدار 1",
  },
  "https://www.uqn.gov.sa/decisions-and-regulations/4001822": {
    version: "معدلة بقرار وزير السياحة 1447/3825؛ نُشرت 2026-09-11",
  },
  "https://www.uqn.gov.sa/decisions-and-regulations/rules-and-regulations/4001839": {
    version: "معدل بقرار 1448/856؛ نُشر 2026-09-14",
  },
  "https://www.uqn.gov.sa/decisions-and-regulations/4001816": {
    version: "نُشرت 2026-09-11",
  },
  "https://www.uqn.gov.sa/decisions-and-regulations/authorities/4000857": {
    version: "نُشرت 1447/11/14هـ (2026-05-01)",
  },
  "https://sdaia.gov.sa/en/MediaCenter/KnowledgeCenter/ResearchLibrary/AIPrinciplesMedia.pdf": {
    version: "مبادئ الذكاء الاصطناعي في الإعلام (2026)؛ وإرشادات التزييف العميق SDAIA-P119 الإصدار 2 (مايو 2025)",
  },
};

// D246 (coordinator): advisory rules REG-FIN found not judgeable from the ad alone go back to their pre-advisory
// state (20261129130000 moved them from draft). Reasons from docs/transformation/notes/reg-fin.md.
export const ADVISORY_WITHDRAWN = {
  "SA-BANK-022": "مشروعية المنتج تتطلب سجلات من خارج الإعلان",
  "SAMA-ADV-05-2": "حقوق الملكية الفكرية لا تظهر في محتوى الإعلان",
  "SAMA-ADV-05-8": "استخدام صورة العملة يعتمد على خطاب عدم ممانعة",
  "SAMA-ADV-09": "الموافقة الكتابية سجل خارج الإعلان",
  "SAMA-ADV-10": "عدم الإرسال لمن هم دون 18 عاماً واجب استهداف لا يظهر في المحتوى",
  "SAMA-ADV-13": "المادة لا تشترط إظهار رقم الترخيص في الإعلان",
  "CMA-CMI-35-RETAIL": "القاعدة تُغفل استثناء الملاءمة وتعتمد على بيانات المتلقي",
  "SA-CMA-008": "واجب يخص الاتصال المباشر لا الإعلان المعدّ مسبقاً",
  "SA-CMA-015": "الحكم بعدم الصحة يتطلب وقائع من خارج الإعلان",
};

const FIELDS = [
  "code",
  "authority",
  "original_url",
  "verified_url",
  "source_title",
  "article_ref",
  "document_page",
  "effective_date",
  "link_status",
  "verification",
  "legal_review",
  "evidence",
  "notes",
  "action",
  "advisory_eligible",
];
const VERIFICATIONS = new Set([
  "direct_article_verified",
  "official_document_article_unconfirmed",
  "official_source_verified",
  "relevant_incomplete",
  "source_mismatch",
  "source_unavailable",
  "manual_review_required",
  "outdated_superseded",
  "broken_link",
  "internal_system_check",
]);
const LINK_STATUSES = new Set([
  "ok",
  "redirect",
  "broken_404",
  "forbidden_403",
  "gone_410",
  "server_error",
  "dns_failure",
  "timeout",
  "bot_blocked",
  "soft_404",
  "generic_homepage",
  "not_checked",
]);

// Cited files that still answer but were superseded by the authority (REG-FIN: CMA's own regulations page links the
// 2026-01-07 version, ending "-ar.pdf"; the "_ar.pdf" file is the 2025-09-01 text).
export const SUPERSEDED_URLS = new Set([
  "https://cma.gov.sa/RulesRegulations/Regulations/Documents/the_Capital_Market_Institutions_Regulations_ar.pdf",
]);
const UNUSABLE_LINK = new Set(["bot_blocked", "broken_404", "gone_410", "soft_404", "generic_homepage", "dns_failure"]);

/**
 * Whether the rule's displayed source_url becomes the verified URL: the researcher marked it `corrected`, or the cited
 * link is unusable / superseded / redirected and the verified URL is an official page whose article was actually read (the
 * action may be `flagged` for an unrelated reason, e.g. wording or advisory eligibility).
 */
export function shouldReplaceSourceUrl(r) {
  if (!r.verified_url || r.verified_url === r.original_url) return false;
  if (r.action === "corrected") return true;
  return (
    r.verification === "direct_article_verified" &&
    (UNUSABLE_LINK.has(r.link_status) || SUPERSEDED_URLS.has(r.original_url) || r.link_status === "redirect")
  );
}

/** Validate inventory rows (POLISH_CONTRACTS §6) and return the compact rows embedded in the migration. */
export function buildMigrationRows(batches) {
  const out = [];
  const seen = new Set();
  const errors = [];
  for (const { batch, rows } of batches) {
    for (const r of rows) {
      const where = `${batch}:${r && r.code}`;
      if (!r || typeof r.code !== "string" || !r.code) {
        errors.push(`${where} missing code`);
        continue;
      }
      if (seen.has(r.code)) errors.push(`${where} duplicate code`);
      seen.add(r.code);
      if (!VERIFICATIONS.has(r.verification)) errors.push(`${where} bad verification ${r.verification}`);
      if (!LINK_STATUSES.has(r.link_status)) errors.push(`${where} bad link_status ${r.link_status}`);
      if (!["kept", "corrected", "flagged"].includes(r.action)) errors.push(`${where} bad action ${r.action}`);
      if (r.document_page != null && !(Number.isInteger(r.document_page) && r.document_page > 0))
        errors.push(`${where} bad page`);
      if (r.effective_date != null && !/^\d{4}-\d{2}-\d{2}$/.test(r.effective_date))
        errors.push(`${where} bad effective_date`);
      for (const k of ["original_url", "verified_url"])
        if (r[k] != null && !/^https?:\/\//i.test(r[k])) errors.push(`${where} bad ${k}`);
      if (r.action === "corrected" && !r.verified_url) errors.push(`${where} corrected without verified_url`);
      const row = { batch };
      for (const k of FIELDS) row[k] = r[k] ?? null;
      row.replace_source_url = shouldReplaceSourceUrl(r);
      const v = SOURCE_VERSIONS[r.verified_url] || null;
      row.source_version = v ? v.version : null;
      row.source_date = v && v.source_date ? v.source_date : null;
      out.push(row);
    }
  }
  if (errors.length) throw new Error(`inventory errors:\n${errors.join("\n")}`);
  return out.sort((a, b) => a.code.localeCompare(b.code));
}

function sqlDollar(tag, text) {
  if (text.includes(`$${tag}$`)) throw new Error("dollar tag collision");
  return `$${tag}$${text}$${tag}$`;
}

const VERSION_FILTER =
  "rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')";

export function renderDataMigration(rows, inputs) {
  const counts = {};
  for (const r of rows) counts[r.batch] = (counts[r.batch] || 0) + 1;
  const withdraw = Object.entries(ADVISORY_WITHDRAWN)
    .map(([c, why]) => `      (${sqlDollar("q", c)}, ${sqlDollar("q", why)})`)
    .join(",\n");
  const batches = Object.entries(counts)
    .map(([b, n]) => `${b} ${n}`)
    .join(", ");
  return `-- REG (D245+): rule source verification data. GENERATED by \`node scripts/check-regulatory-sources.mjs emit-migration\`
-- from ${inputs.join(" + ")} (${batches} rules). Do not edit by hand: edit the inventory and regenerate.
--
-- For the rule rows of the published rulebook (and of the 2026.11-v2 release that seed.sql publishes on a fresh
-- install; archived rulebook versions keep their historical citations untouched):
--   * writes the verification metadata (verified URL, document title, page, verification state, link status, last
--     verified date, effective date, version, evidence, notes, advisory-candidate proposal);
--   * changes source_url ONLY where the inventory corrects it (\`corrected\`, or a bot-blocked / superseded / dead cited
--     link whose article was read in the verified document); the original is kept in source_original_url and in the
--     history; refines article_ref only where the article was read (\`direct_article_verified\`);
--   * appends one history row per change to rule_source_verifications (history is never rewritten);
--   * D246: moves the 9 advisory rules REG-FIN found not judgeable from the ad alone back to draft (their state before
--     20261129130000), with change_reason and a history row. This only tightens: nothing is activated, review_state is
--     never raised, no legal review is claimed;
--   * replaces the outdated finance-companies citation (2013 regulation Art. 86, «غير ساري») with Art. 90 of the
--     current implementing regulation 179/م ش ت (rulebook.sama.gov.sa/ar/node/10698, read by REG-FIN).
-- Idempotent: a rule row already recorded by this migration is skipped. seed.sql must call
-- public.reg_apply_rule_source_verification() after c3_fix_rule_metadata() (the seeded creator rules exist only then).
-- Rollback: rollbacks/20261130130000_v2_rule_source_data.down.sql.

-- ---- 1. Sources: the current finance-companies regulation; the old citation is superseded ------------------------
insert into public.regulatory_sources (id, authority, title_ar, title_en, identifiers, url, status, verification, verified_at, verified_by, notes)
values ('sama-fc-impl-art90', 'SAMA', $q$اللائحة التنفيذية لنظام مراقبة شركات التمويل — المادة 90$q$,
  'Finance Companies Control Law Implementing Regulation, Art. 90', $q$179/م ش ت · 2026/1/11 (تعميم 472038006، 2025-12-22)$q$,
  'https://rulebook.sama.gov.sa/ar/node/10698', 'in_force', 'official_text_opened', '${VERIFIED_ON}',
  $q$REG-FIN (سَليم) — قراءة النص الرسمي، ليست مراجعة قانونية$q$,
  $q$REG (2026-11-29): الحالة «نافذ» في دليل أنظمة البنك المركزي؛ المادة 90 تحيل إلى ضوابط الإعلان. تحل محل المادة 86 من لائحة 2013 غير السارية.$q$)
on conflict (id) do nothing;
update public.regulatory_sources set status = 'superseded',
  notes = concat_ws(' ', notes, $q$REG (2026-11-29): لائحة 2013 «غير ساري» في دليل أنظمة البنك المركزي (rulebook.sama.gov.sa/ar/node/226)؛ الإعلان في اللائحة الحالية بالمادة 90 (sama-fc-impl-art90).$q$)
where id = 'sama-fc-impl-art86' and status <> 'superseded';
-- Source rows whose cited link was replaced by a verified official page (the same documents the rules below cite).
update public.regulatory_sources set url = 'https://rulebook.sama.gov.sa/ar/node/1727',
  notes = concat_ws(' ', notes, $q$REG (2026-11-29): ملف PDF على sama.gov.sa يعيد صفحة حجب (WAF)؛ النص نفسه في دليل أنظمة البنك المركزي.$q$)
where id = 'sa:SAMA' and url ~* 'www\\.sama\\.gov\\.sa/.*\\.pdf$';
update public.regulatory_sources set url = 'https://cma.gov.sa/RulesRegulations/Regulations/Documents/the_Capital_Market_Institutions_Regulations-ar.pdf',
  identifiers = $q$معدلة بقرار مجلس الهيئة 2-3-2026 وتاريخ 1447/07/18هـ (2026-01-07)$q$,
  notes = concat_ws(' ', notes, $q$REG (2026-11-29): الملف السابق (_ar.pdf) نسخة 2025-09-01 المستبدلة؛ صفحة أنظمة الهيئة تربط بهذه النسخة.$q$)
where id = 'sa:CMA' and url like '%the_Capital_Market_Institutions_Regulations_ar.pdf';
update public.regulatory_sources set url = 'https://sdaia.gov.sa/ar/MediaCenter/KnowledgeCenter/ResearchLibrary/GuidelinesOnDeepfakeEthics.pdf',
  identifiers = $q$SDAIA-P119، الإصدار 2، مايو 2025$q$,
  notes = concat_ws(' ', notes, $q$REG (2026-11-29): كان الرابط الصفحة الرئيسية لسدايا؛ هذه وثيقة إرشادات التزييف العميق نفسها (إرشادية، غير ملزمة).$q$)
where id = 'sdaia-deepfakes' and url ~* '^https?://sdaia\\.gov\\.sa/?$';

-- ---- 2. Rules: verification metadata, corrected links, history ------------------------------------------------------
create or replace function public.reg_apply_rule_source_verification()
returns integer language plpgsql security definer set search_path = '' as $fn$
declare
  _tag constant text := 'migration 20261130130000 (REG, D245+)';
  _at constant timestamptz := '${VERIFIED_ON}T12:00:00Z';
  _data constant jsonb := ${sqlDollar("regsrc", JSON.stringify(rows))}::jsonb;
  e jsonb;
  r public.rules;
  _n integer := 0;
  _url text;
  _ref text;
  _cit jsonb;
  w record;
begin
  for e in select value from jsonb_array_elements(_data) loop
    for r in select * from public.rules x where x.code = e->>'code' and x.${VERSION_FILTER} for update loop
      continue when exists (select 1 from public.rule_source_verifications h where h.rule_id = r.id and h.recorded_by = _tag
                            and h.change_kind in ('source_verification', 'url_correction'));
      _url := case when (e->>'replace_source_url')::boolean and nullif(e->>'verified_url', '') is not null then e->>'verified_url' else r.source_url end;
      _ref := case when e->>'verification' = 'direct_article_verified' and nullif(trim(e->>'article_ref'), '') is not null
                   then e->>'article_ref' else r.article_ref end;
      update public.rules set
        source_original_url = case when _url is distinct from r.source_url then coalesce(r.source_original_url, r.source_url) else r.source_original_url end,
        source_url = _url,
        article_ref = _ref,
        source_verified_url = nullif(e->>'verified_url', ''),
        source_title = nullif(e->>'source_title', ''),
        source_document_page = (e->>'document_page')::integer,
        source_verification = e->>'verification',
        source_link_status = e->>'link_status',
        source_verified_at = _at,
        source_effective_date = (e->>'effective_date')::date,
        source_version = coalesce(nullif(e->>'source_version', ''), r.source_version),
        source_date = coalesce(nullif(e->>'source_date', ''), r.source_date),
        source_evidence = nullif(e->>'evidence', ''),
        source_verification_notes = nullif(e->>'notes', ''),
        source_advisory_candidate = coalesce((e->>'advisory_eligible')::boolean, false)
      where id = r.id;
      insert into public.rule_source_verifications (rule_id, rule_code, rulebook_version_id, recorded_at, recorded_by, batch, change_kind,
        verification, link_status, legal_review, original_url, verified_url, previous_source_url, source_url, source_title, article_ref,
        previous_article_ref, document_page, effective_date, source_version, previous_review_state, review_state, evidence, notes, action,
        advisory_eligible)
      values (r.id, r.code, r.rulebook_version_id, _at, _tag, e->>'batch',
        case when _url is distinct from r.source_url then 'url_correction' else 'source_verification' end,
        e->>'verification', e->>'link_status', e->>'legal_review', nullif(e->>'original_url', ''), nullif(e->>'verified_url', ''),
        r.source_url, _url, nullif(e->>'source_title', ''), _ref, r.article_ref, (e->>'document_page')::integer, (e->>'effective_date')::date,
        nullif(e->>'source_version', ''), r.review_state, r.review_state, nullif(e->>'evidence', ''), nullif(e->>'notes', ''), e->>'action',
        coalesce((e->>'advisory_eligible')::boolean, false));
      _n := _n + 1;
    end loop;
  end loop;

  -- D246: advisory -> draft (never the other way). A rule that is no longer advisory is left alone.
  for w in
    select x.id, x.code, x.rulebook_version_id, v.why from public.rules x
    join (values
${withdraw}
    ) as v(code, why) on v.code = x.code
    where x.review_state = 'advisory' and x.${VERSION_FILTER}
  loop
    update public.rules set review_state = 'draft',
      change_reason = 'D246 (2026-11-30): أُعيدت من «استشارية» إلى «مسودة» بعد التحقق من المصدر الرسمي: ' || w.why
        || '. لا يمكن الحكم على المعيار من محتوى الإعلان وحده. ليست مراجعة قانونية.'
    where id = w.id;
    insert into public.rule_source_verifications (rule_id, rule_code, rulebook_version_id, recorded_at, recorded_by, batch, change_kind,
      verification, legal_review, source_url, article_ref, previous_review_state, review_state, notes, action, advisory_eligible)
    select w.id, w.code, w.rulebook_version_id, _at, _tag, 'financial', 'advisory_withdrawn', x.source_verification, 'pending',
      x.source_url, x.article_ref, 'advisory', 'draft', 'D246: ' || w.why, 'flagged', false
    from public.rules x where x.id = w.id;
  end loop;

  -- Outdated finance-companies citation (Art. 86 of the 2013 regulation) -> Art. 90 of the current regulation.
  for r in select * from public.rules x
      where x.additional_citations @> '[{"source_id": "sama-fc-impl-art86"}]'::jsonb and x.${VERSION_FILTER}
        and exists (select 1 from public.regulatory_sources s where s.id = 'sama-fc-impl-art90')
  loop
    select coalesce(jsonb_agg(case when c->>'source_id' = 'sama-fc-impl-art86'
                                   then c || jsonb_build_object('source_id', 'sama-fc-impl-art90', 'article_ref', '90') else c end), '[]'::jsonb)
      into _cit from jsonb_array_elements(r.additional_citations) c;
    update public.rules set additional_citations = _cit where id = r.id;
    insert into public.rule_source_verifications (rule_id, rule_code, rulebook_version_id, recorded_at, recorded_by, batch, change_kind,
      verification, legal_review, source_url, article_ref, previous_review_state, review_state, previous_additional_citations, notes, action)
    values (r.id, r.code, r.rulebook_version_id, _at, _tag, 'financial', 'citation_superseded', 'outdated_superseded', 'pending',
      'https://rulebook.sama.gov.sa/ar/node/10698', '90', r.review_state, r.review_state, r.additional_citations,
      $q$الاستشهاد الإضافي بالمادة 86 من لائحة 2013 (غير سارية) استُبدل بالمادة 90 من اللائحة التنفيذية الحالية 179/م ش ت.$q$, 'corrected');
  end loop;
  return _n;
end $fn$;
revoke all on function public.reg_apply_rule_source_verification() from public, anon, authenticated;
grant execute on function public.reg_apply_rule_source_verification() to service_role;

select public.reg_apply_rule_source_verification();
`;
}

async function emitMigration(argv) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  let out = path.join(root, "backend/supabase/migrations/20261130130000_v2_rule_source_data.sql");
  const inputs = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--out") out = argv[++i];
    else if (argv[i] === "--input") inputs.push(argv[++i]);
    else throw new Error(`unknown argument ${argv[i]}`);
  }
  if (!inputs.length) {
    const dir = path.join(root, "docs/transformation/regsrc");
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".json")).sort()) inputs.push(path.join(dir, f));
  }
  const batches = inputs.map((f) => ({ batch: path.basename(f, ".json"), rows: JSON.parse(fs.readFileSync(f, "utf8")) }));
  const rows = buildMigrationRows(batches);
  const rel = inputs.map((f) => path.relative(root, path.resolve(f)).replace(/\\/g, "/"));
  fs.writeFileSync(out, renderDataMigration(rows, rel));
  console.error(`wrote ${out} (${rows.length} rules)`);
}

// ---------------------------------------------------------------------------------------------------------------
// emit-report: SALEEM_REGULATORY_SOURCE_VERIFICATION.md from the inventory, the latest link check
// (docs/transformation/notes/reg-links.json) and the internal navigation results (docs/transformation/notes/reg-nav.json)
//   node scripts/check-regulatory-sources.mjs emit-report [--out <file.md>]
// ---------------------------------------------------------------------------------------------------------------

/** Rules the engine applies today (C3: illustrative creator rules and SALEEM's checks). */
export const ACTIVE_CODES = new Set([
  "MAW-01", "MAW-02", "MAW-03", "MAW-04", "CNT-01", "CNT-02", "CNT-03", "CNT-04", "CNT-05", "CNT-06", "AI-01", "COM-01",
  "SYS-INJECTION", "SYS-CLAIMS", "SYS-DISCLAIMERS",
]);
const RELEVANCE = {
  direct_article_verified: "Article verified in the official text",
  official_document_article_unconfirmed: "Official document; article not confirmed",
  official_source_verified: "Official source verified",
  relevant_incomplete: "Relevant, incomplete",
  source_mismatch: "Source mismatch",
  source_unavailable: "Source unavailable",
  manual_review_required: "Manual review required",
  outdated_superseded: "Outdated / superseded",
  broken_link: "Broken link",
  internal_system_check: "Internal SALEEM check (no regulation)",
};

function shortUrl(u) {
  if (!u) return "—";
  try {
    const x = new URL(u);
    let last = decodeURIComponent(x.pathname.split("/").filter(Boolean).pop() || "");
    if (last.length > 34) last = `${last.slice(0, 31)}…`;
    const label = `${x.host}${last ? `/…/${last}` : ""}`.replace(/\|/g, "\\|").replace(/[[\]]/g, "");
    return `[${label}](${u.replace(/\)/g, "%29").replace(/ /g, "%20")})`;
  } catch {
    return u;
  }
}
const cell = (v) => (v == null || v === "" ? "—" : String(v).replace(/\|/g, "\\|").replace(/\r?\n/g, " "));

export function renderReport({ batches, links, nav, generatedOn }) {
  const rows = batches.flatMap(({ batch, rows }) => rows.map((r) => ({ ...r, batch })));
  const linkBy = new Map(links.map((l) => [l.url, l]));
  const inventoryUrls = new Set(rows.flatMap((r) => [r.original_url, r.verified_url]).filter(Boolean));
  const byStatus = (s) => links.filter((l) => l.link_status === s).length;
  const replaced = rows.filter((r) => shouldReplaceSourceUrl(r));
  const withdrawn = rows.filter((r) => ADVISORY_WITHDRAWN[r.code]);
  const art86 = new Set(["SAMA-ADV-03-1", "SAMA-ADV-03-8", "SAMA-ADV-05-1"]);
  const incorrect = rows.filter(
    (r) =>
      ["source_mismatch", "outdated_superseded", "broken_link"].includes(r.verification) ||
      ["generic_homepage", "bot_blocked", "broken_404", "gone_410", "soft_404"].includes(r.link_status) ||
      SUPERSEDED_URLS.has(r.original_url),
  );
  const count = (f) => rows.filter(f).length;
  const advisoryNow = rows.filter((r) => r.batch === "financial" && r.advisory_eligible).length;
  const T = [
    ["Rules inspected", rows.length, batches.map((b) => `${b.batch} ${b.rows.length}`).join(", ")],
    ["Unique URLs in the inventory (cited + verified)", inventoryUrls.size, ""],
    ["Unique URLs link-checked (inventory + live rulebook + source table)", links.length, `checked ${generatedOn}`],
    ["Working (HTTP 200, no redirect)", byStatus("ok"), "a working link is not proof of relevance"],
    ["Working after redirect", byStatus("redirect"), "same document after the redirect"],
    ["Working in browsers, incomplete TLS chain for Node", byStatus("tls_error"), "mc.gov.sa omits its intermediate certificate"],
    [
      "Broken (404 / 410 / DNS / soft 404)",
      byStatus("broken_404") + byStatus("gone_410") + byStatus("dns_failure") + byStatus("soft_404"),
      "",
    ],
    ["Generic homepages", byStatus("generic_homepage"), ""],
    ["Bot-blocked (WAF)", byStatus("bot_blocked"), "not broken; replaced where the same text is on a reachable official page"],
    ["Forbidden (403)", byStatus("forbidden_403"), ""],
    ["Timeout from this network", byStatus("timeout"), "laws.boe.gov.sa; the same law was read on another official copy"],
    ["Rules with an incorrect, unusable or outdated citation", incorrect.length, "homepage, WAF page, superseded file, mismatch"],
    ["Rules whose displayed link was corrected or made precise", replaced.length, "original kept in source_original_url and the history"],
    [
      "… of which the cited link worked and now points to the exact section",
      replaced.filter((r) => !incorrect.includes(r)).length,
      "e.g. SAMA Rulebook node/1715 (whole document) → node/1727 (articles)",
    ],
    ["Rules verified at article level", count((r) => r.verification === "direct_article_verified"), ""],
    ["Rules with an official source verified (not article level)", count((r) => r.verification === "official_source_verified"), ""],
    ["Rules partly supported (relevant, incomplete)", count((r) => r.verification === "relevant_incomplete"), ""],
    [
      "Unresolved (manual review / unavailable / mismatch)",
      count((r) => ["manual_review_required", "source_unavailable", "source_mismatch", "broken_link"].includes(r.verification)),
      "",
    ],
    ["Internal SALEEM checks (no regulation)", count((r) => r.verification === "internal_system_check"), ""],
    [
      "Need legal review (flagged: wording, scope, exceptions, applicability)",
      count((r) => r.action === "flagged"),
      "every rule still has legal_review = pending",
    ],
    [
      "Advisory-eligible (proposal)",
      count((r) => r.advisory_eligible),
      `financial ${advisoryNow} (the advisory tier after D246), general ${count((r) => r.batch === "general" && r.advisory_eligible)} (proposal only, not applied)`,
    ],
    ["Advisory rules withdrawn (D246)", withdrawn.length, "advisory → draft"],
    ["Must stay inactive (not applied, not advisory-eligible)", count((r) => !ACTIVE_CODES.has(r.code) && !r.advisory_eligible), "until legal review"],
  ];
  const navRows = (nav || []).map((n) => `| ${cell(n.check)} | ${cell(n.context)} | ${cell(n.result)} | ${cell(n.notes)} |`);
  const table = [...rows]
    .sort((a, b) => a.authority.localeCompare(b.authority) || a.code.localeCompare(b.code, "en", { numeric: true }))
    .map((r) => {
      const page = r.document_page ? `p. ${r.document_page}` : "";
      const art = [r.article_ref, page].filter(Boolean).join(" · ");
      const fresh = linkBy.get(r.original_url);
      const ls =
        fresh && fresh.link_status !== r.link_status && r.link_status !== "not_checked"
          ? `${r.link_status} (recheck ${generatedOn}: ${fresh.link_status})`
          : r.link_status;
      const legal = r.action === "flagged" ? "pending · flagged for legal review" : "pending";
      const act = [
        r.action,
        shouldReplaceSourceUrl(r) ? "link corrected" : null,
        ADVISORY_WITHDRAWN[r.code] ? "advisory withdrawn (D246)" : null,
        art86.has(r.code) ? "Art. 86 citation superseded → Art. 90" : null,
        r.advisory_eligible ? "advisory-eligible" : null,
      ]
        .filter(Boolean)
        .join("; ");
      return `| ${cell(r.code)} | ${cell(r.authority)} | ${cell(r.title_ar)} | ${shortUrl(r.original_url)} | ${shortUrl(r.verified_url)} | ${cell(art)} | ${cell(ls)} | ${cell(RELEVANCE[r.verification] || r.verification)} | ${legal} | ${cell(act)} |`;
    });
  return `# SALEEM regulatory source verification

Generated ${generatedOn} by \`node scripts/check-regulatory-sources.mjs emit-report\` from \`docs/transformation/regsrc/*.json\`
(REG: 137 general rules; REG-FIN: 101 SAMA/CMA rules), the link check \`docs/transformation/notes/reg-links.json\` and the
internal navigation results \`docs/transformation/notes/reg-nav.json\`. Do not edit by hand.

**What this is.** Every rule of the published rulebook (draft, advisory, archived and system rules included) was traced
to the official source it cites; the source was opened and read where reachable; the article, page and a short quote
were recorded only when actually read. **What this is not.** Source verification is not a legal review and changes no
rule's status: nothing was activated or promoted. The only status changes are the nine D246 advisory withdrawals
(advisory → draft), which tighten.

The data is applied by migration \`20261130130000_v2_rule_source_data.sql\` (generated from the same inventory) into the
columns of \`20261130100000_v2_rule_source_verification.sql\`, with an append-only history (\`rule_source_verifications\`),
so later verifications never rewrite what an earlier report showed. The Rules page shows each rule's official reference
with its article, page and verification state.

## Totals

| Measure | Count | Note |
|---|---|---|
${T.map(([a, b, c]) => `| ${a} | ${b} | ${c} |`).join("\n")}

## Main findings

- **SAMA advertising rules**: the cited \`www.sama.gov.sa\` PDF answers HTTP 200 with a WAF block page (bot-blocked, not
  broken). The same rules are on the SAMA Rulebook (\`rulebook.sama.gov.sa/ar/node/1727\`, «نافذ», version 1, circular
  44064343 of 2023-03-05); the 33 \`sa:SAMA\` rules and the source row now point there.
- **CMA**: the cited PDF works but is the **superseded** 2025-09-01 text. CMA's regulations page links the version amended
  on 2026-01-07 (Board resolution 2-3-2026); all 37 CMA rules now cite it, with that version and date. New **Article
  33(g)** (a robo-adviser must show its portfolio performance record since inception and comply with Annex 5-1) has **no
  rule**: a coverage gap for legal review.
- **Finance companies**: the extra citation \`sama-fc-impl-art86\` (2013 implementing regulation, «غير ساري») is marked
  superseded; SAMA-ADV-03-1, 03-8 and 05-1 now cite Article 90 of the current regulation 179/م ش ت
  (\`rulebook.sama.gov.sa/ar/node/10698\`), which REG-FIN read (Art. 90 refers to the advertising rules). The history keeps
  the old citation.
- **D246**: SA-BANK-022, SAMA-ADV-05-2, SAMA-ADV-05-8, SAMA-ADV-09, SAMA-ADV-10, SAMA-ADV-13, CMA-CMI-35-RETAIL, SA-CMA-008 and
  SA-CMA-015 cannot be judged from the advertisement alone; they leave the advisory tier (back to draft, their state before
  20261129130000), with a \`change_reason\` and a history row. 36 stay advisory.
- **Wording mismatches** (flagged, not rewritten): SAMA-ADV-03-5 and 03-8 add «matches approved data»; SAMA-ADV-05-3 reverses
  the 3-9/5-3 relationship; CMA Annex 5-1 items 6-19 apply only to prepared ads for specific securities (a condition not in
  the rule text); SA-FOOD-016 omits the FAQ 12 exemption for audio and live video; SA-GEN-003 omits the e-shop
  authentication exception; SA-DEV-004 item 29 reads the opposite of the rule; SA-TR-004 adds the licence category.
- **Duplicates**: the 33 \`SA-BANK-*\` and 12 \`SA-CMA-*\` drafts duplicate SAMA-ADV / CMA-CMI rules (\`possible_duplicate_of\`).
- **Creator content controls** (CNT-01, CNT-02, CNT-04): no official instrument was found for children in daily content,
  domestic workers or showing off wealth; they cite the GMedia homepage and stay «manual review required». CNT-03/05/06
  map to Audiovisual Media Law Art. 5 paragraphs (partial). MAW-01 and MAW-03 rest on GMedia's **draft** controls
  (Istitlaa consultation), not a final instrument.
- **SDAIA (AI-01)**: the AI Principles in Media and the Deepfakes Guidelines are guidance, not binding law.
- **laws.boe.gov.sa** timed out from this network (three attempts by the researchers, again on ${generatedOn}); the same
  E-Commerce Law and Audiovisual Media Law were read on other official copies (MISA, GMedia). The BOE links were kept, not
  marked broken.
- **mc.gov.sa** serves an incomplete certificate chain (browsers complete it, Node does not); its pages were read during
  the research and stay \`ok\` in the inventory.
- **sama-adv-circular-2023** (a source row, no rule cites it directly): \`rulebook.sama.gov.sa/en/node/10258/revisions/…\`
  answers 403 (a CMS «Access denied»); the rules cite node/1715 and node/1727 instead.

## Internal navigation tests

| Check | Context | Result | Notes |
|---|---|---|---|
${navRows.join("\n") || "| — | — | not run | — |"}

## Every rule

| Rule Code | Authority | Rule Title | Original URL | Verified URL | Article/Page | Link Status | Source Relevance | Legal Review Status | Action Taken |
|---|---|---|---|---|---|---|---|---|---|
${table.join("\n")}
`;
}

async function emitReport(argv) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  let out = path.join(root, "docs", "saleem-v2", "legal", "SALEEM_REGULATORY_SOURCE_VERIFICATION.md");
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--out") out = argv[++i];
    else throw new Error(`unknown argument ${argv[i]}`);
  }
  const dir = path.join(root, "docs/transformation/regsrc");
  const batches = fs
    .readdirSync(dir)
    .filter((x) => x.endsWith(".json"))
    .sort()
    .map((f) => ({ batch: path.basename(f, ".json"), rows: JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")) }));
  const notes = path.join(root, "docs/transformation/notes");
  const links = JSON.parse(fs.readFileSync(path.join(notes, "reg-links.json"), "utf8"));
  const navFile = path.join(notes, "reg-nav.json");
  const nav = fs.existsSync(navFile) ? JSON.parse(fs.readFileSync(navFile, "utf8")) : [];
  fs.writeFileSync(out, renderReport({ batches, links, nav, generatedOn: VERIFIED_ON }));
  console.error(`wrote ${out}`);
}

const invokedDirectly =
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (invokedDirectly) {
  const run =
    process.argv[2] === "emit-migration"
      ? emitMigration(process.argv.slice(3))
      : process.argv[2] === "emit-report"
        ? emitReport(process.argv.slice(3))
        : main();
  run.catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
