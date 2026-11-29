// Pure helpers of scripts/check-regulatory-sources.mjs (REG stream): URL safety, homepage / soft-404 / bot
// heuristics, classification and de-duplication. No network.
import { describe, expect, it } from "vitest";
// @ts-expect-error: plain ESM script without type declarations
import * as lc from "../../scripts/check-regulatory-sources.mjs";

describe("isBlockedAddress", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "224.0.0.1",
    "255.255.255.255",
    "198.18.0.1",
    "::1",
    "::",
    "fe80::1",
    "fd00:ec2::254",
    "fc00::1",
    "ff02::1",
    "::ffff:127.0.0.1",
    "::ffff:169.254.169.254",
    "::ffff:7f00:1",
    "64:ff9b::a9fe:a9fe",
    "2001:db8::1",
    "2002:7f00:0001::1",
    "not-an-ip",
  ])("refuses %s", (ip) => {
    expect(lc.isBlockedAddress(ip)).toBe(true);
  });

  it.each([
    "8.8.8.8",
    "1.1.1.1",
    "172.32.0.1",
    "100.128.0.1",
    "2a00:1450:4001:80b::200e",
    "::ffff:8.8.8.8",
  ])("allows public %s", (ip) => {
    expect(lc.isBlockedAddress(ip)).toBe(false);
  });
});

describe("checkUrlSafety", () => {
  it("allows official https and http URLs", () => {
    expect(
      lc.checkUrlSafety("https://www.sfda.gov.sa/ar/regulations/19180").ok,
    ).toBe(true);
    expect(lc.checkUrlSafety("http://laws.boe.gov.sa/BoeLaws/Laws").ok).toBe(
      true,
    );
  });

  it.each([
    ["file:///etc/passwd", "scheme_not_allowed"],
    ["ftp://example.com/x", "scheme_not_allowed"],
    ["javascript:alert(1)", "scheme_not_allowed"],
    ["http://localhost:3000/", "blocked_host"],
    ["http://api.localhost/", "blocked_host"],
    ["http://metadata.google.internal/computeMetadata/v1/", "blocked_host"],
    ["http://169.254.169.254/latest/meta-data/", "blocked_address"],
    ["http://[::1]/", "blocked_address"],
    ["http://[fd00:ec2::254]/", "blocked_address"],
    ["http://127.1/", "blocked_address"],
    ["http://2130706433/", "blocked_address"],
    ["http://0x7f000001/", "blocked_address"],
    ["https://user:pw@sfda.gov.sa/", "credentials_in_url"],
    ["http://intranet/", "single_label_host"],
    ["https://sfda.gov.sa:22/", "port_not_allowed"],
    ["not a url", "invalid_url"],
  ])("refuses %s (%s)", (url, reason) => {
    const r = lc.checkUrlSafety(url);
    expect(r.ok).toBe(false);
    expect(r.reason).toBe(reason);
  });
});

describe("isGenericHomepage", () => {
  it.each([
    "https://gmedia.gov.sa/ar",
    "https://gmedia.gov.sa/",
    "https://sdaia.gov.sa",
    "https://saleem.app",
    "https://www.sama.gov.sa/ar-sa/Pages/default.aspx",
    "https://sdaia.gov.sa/ar/default.aspx",
  ])("flags %s", (url) => {
    expect(lc.isGenericHomepage(url)).toBe(true);
  });

  it.each([
    "https://www.sfda.gov.sa/sites/default/files/2024-03/FOODFEEDPISTCIDE.pdf",
    "https://www.uqn.gov.sa/decisions-and-regulations/4001822",
    "https://laws.boe.gov.sa/BoeLaws/Laws/LawDetails/360de590-0286-4fa5-a243-aa9100c31979/1",
    "https://mc.gov.sa/ar/mediacenter/News/Pages/21-09-25-01.aspx",
  ])("does not flag deep link %s", (url) => {
    expect(lc.isGenericHomepage(url)).toBe(false);
  });

  it("uses homepage-like titles on short paths", () => {
    expect(
      lc.isGenericHomepage(
        "https://example.gov.sa/portal/main",
        "الصفحة الرئيسية",
      ),
    ).toBe(true);
    expect(
      lc.isGenericHomepage("https://example.gov.sa/a/b/c/law-42", "Home"),
    ).toBe(false);
  });
});

describe("soft 404 and bot heuristics", () => {
  it("detects error titles and short error bodies", () => {
    expect(lc.isSoft404("404 - Page Not Found", "")).toBe(true);
    expect(lc.isSoft404("", "<h1>عذراً، الصفحة المطلوبة غير موجودة</h1>")).toBe(
      true,
    );
    expect(
      lc.isSoft404(
        "نظام التجارة الإلكترونية",
        "<p>" + "نص ".repeat(400) + "</p>",
      ),
    ).toBe(false);
  });

  it("detects WAF challenge pages", () => {
    expect(lc.isBotBlocked(403, { server: "cloudflare" }, "", "")).toBe(true);
    expect(lc.isBotBlocked(200, { "cf-mitigated": "challenge" }, "", "")).toBe(
      true,
    );
    expect(lc.isBotBlocked(200, {}, "Just a moment...", "")).toBe(true);
    expect(
      lc.isBotBlocked(
        200,
        {},
        "",
        "The requested URL was rejected. Please consult with your administrator.",
      ),
    ).toBe(true);
    expect(
      lc.isBotBlocked(403, { server: "Microsoft-IIS/10.0" }, "Forbidden", ""),
    ).toBe(false);
  });
});

describe("classifyResult", () => {
  it("maps outcomes to the contract vocabulary", () => {
    expect(lc.classifyResult({ http_status: 200, redirect_chain: [] })).toBe(
      "ok",
    );
    expect(
      lc.classifyResult({
        http_status: 200,
        redirect_chain: [{ url: "a", status: 301, location: "b" }],
      }),
    ).toBe("redirect");
    expect(
      lc.classifyResult({
        http_status: 200,
        redirect_chain: [],
        generic_homepage: true,
      }),
    ).toBe("generic_homepage");
    expect(
      lc.classifyResult({
        http_status: 200,
        redirect_chain: [],
        soft_404: true,
      }),
    ).toBe("soft_404");
    expect(lc.classifyResult({ http_status: 404 })).toBe("broken_404");
    expect(lc.classifyResult({ http_status: 410 })).toBe("gone_410");
    expect(lc.classifyResult({ http_status: 403 })).toBe("forbidden_403");
    expect(lc.classifyResult({ http_status: 403, bot_blocked: true })).toBe(
      "bot_blocked",
    );
    expect(lc.classifyResult({ http_status: 502 })).toBe("server_error");
    expect(lc.classifyResult({ error: "ENOTFOUND x" })).toBe("dns_failure");
    expect(lc.classifyResult({ error: "timeout" })).toBe("timeout");
    expect(lc.classifyResult({ error: "ECONNREFUSED connect" })).toBe(
      "connection_error",
    );
    expect(lc.classifyResult({ refused: true, error: "blocked_address" })).toBe(
      "refused_unsafe",
    );
  });
});

describe("collectUrls", () => {
  it("dedupes across batches and roles, ignoring fragments and empty values", () => {
    const m = lc.collectUrls([
      {
        batch: "general",
        rows: [
          {
            code: "A-1",
            original_url: "https://x.gov.sa/doc.pdf#page=3",
            verified_url: "https://x.gov.sa/doc.pdf",
          },
          {
            code: "A-2",
            original_url: "https://x.gov.sa/doc.pdf",
            verified_url: null,
          },
        ],
      },
      {
        batch: "db",
        rows: [
          {
            code: "A-3",
            source_url: "https://y.gov.sa/p",
            additional_citations: [{ url: "https://x.gov.sa/doc.pdf" }],
          },
        ],
      },
    ]);
    expect(m.size).toBe(2);
    const e = m.get("https://x.gov.sa/doc.pdf");
    expect([...e.codes].sort()).toEqual(["A-1", "A-2", "A-3"]);
    expect([...e.roles].sort()).toEqual([
      "db_additional_citation",
      "original",
      "verified",
    ]);
  });
});

describe("refinements from the first real run", () => {
  it("treats a CMS access-denied page as a real 403, an edge block or support-ID page as bot-blocked", () => {
    expect(lc.isBotBlocked(403, {}, "Access denied | SAMA Rulebook", "")).toBe(
      false,
    );
    expect(lc.isBotBlocked(403, {}, "Access Denied", "")).toBe(true);
    expect(
      lc.isBotBlocked(
        200,
        {},
        "Bank",
        "Something went wrong in your request, please provide us with the request details by sending the following ID: 1",
      ),
    ).toBe(true);
  });

  it("classifies TLS chain errors and PDFs served as HTML", () => {
    expect(
      lc.classifyResult({
        error:
          "UNABLE_TO_VERIFY_LEAF_SIGNATURE unable to verify the first certificate",
      }),
    ).toBe("tls_error");
    expect(
      lc.classifyResult({
        http_status: 200,
        redirect_chain: [],
        content_mismatch: true,
      }),
    ).toBe("soft_404");
  });
});

describe("data migration and report generation", () => {
  const base = {
    code: "X-1",
    authority: "CMA",
    title_ar: "ع",
    original_url: "https://cma.gov.sa/RulesRegulations/Regulations/Documents/the_Capital_Market_Institutions_Regulations_ar.pdf",
    verified_url: "https://cma.gov.sa/RulesRegulations/Regulations/Documents/the_Capital_Market_Institutions_Regulations-ar.pdf",
    source_title: null,
    article_ref: "33(a)",
    document_page: 40,
    effective_date: null,
    link_status: "ok",
    verification: "direct_article_verified",
    legal_review: "pending",
    evidence: "e",
    notes: null,
    action: "flagged",
    advisory_eligible: false,
  };

  it("replaces the displayed link only for corrected, unusable, superseded or redirected citations read at article level", () => {
    expect(lc.shouldReplaceSourceUrl(base)).toBe(true); // superseded CMA file, flagged for wording
    expect(lc.shouldReplaceSourceUrl({ ...base, original_url: "https://a.gov.sa/x" })).toBe(false);
    expect(
      lc.shouldReplaceSourceUrl({ ...base, original_url: "https://a.gov.sa/x", link_status: "bot_blocked" }),
    ).toBe(true);
    expect(
      lc.shouldReplaceSourceUrl({
        ...base,
        original_url: "https://a.gov.sa/x",
        link_status: "bot_blocked",
        verification: "relevant_incomplete",
      }),
    ).toBe(false);
    expect(lc.shouldReplaceSourceUrl({ ...base, action: "corrected", verification: "relevant_incomplete" })).toBe(true);
    expect(lc.shouldReplaceSourceUrl({ ...base, verified_url: null, action: "corrected" })).toBe(false);
  });

  it("validates inventory rows and refuses invented states", () => {
    const rows = lc.buildMigrationRows([{ batch: "financial", rows: [base] }]);
    expect(rows[0]).toMatchObject({ code: "X-1", replace_source_url: true, source_date: "2026-01-07" });
    expect(() => lc.buildMigrationRows([{ batch: "b", rows: [{ ...base, verification: "approved" }] }])).toThrow(
      /bad verification/,
    );
    expect(() => lc.buildMigrationRows([{ batch: "b", rows: [base, base] }])).toThrow(/duplicate/);
    expect(() => lc.buildMigrationRows([{ batch: "b", rows: [{ ...base, document_page: 0 }] }])).toThrow(/bad page/);
  });

  it("renders the migration with the D246 withdrawals and never activates anything", () => {
    const sql = lc.renderDataMigration(lc.buildMigrationRows([{ batch: "financial", rows: [base] }]), ["x.json"]);
    expect(sql).toContain("review_state = 'draft'");
    expect(sql).not.toMatch(/review_state\s*=\s*'(active|advisory)'\s*,/);
    expect(sql).not.toMatch(/legally_reviewed/);
    for (const code of Object.keys(lc.ADVISORY_WITHDRAWN)) expect(sql).toContain(code);
  });

  it("renders the report with every rule and the required columns", () => {
    const md = lc.renderReport({
      batches: [{ batch: "financial", rows: [base, { ...base, code: "X-2", action: "kept", advisory_eligible: true }] }],
      links: [{ url: base.original_url, link_status: "ok" }],
      nav: [{ check: "deep link", context: "public", result: "pass", notes: "" }],
      generatedOn: "2026-11-29",
    });
    expect(md).toContain(
      "| Rule Code | Authority | Rule Title | Original URL | Verified URL | Article/Page | Link Status | Source Relevance | Legal Review Status | Action Taken |",
    );
    expect(md).toMatch(/\| X-1 \| CMA \|/);
    expect(md).toMatch(/\| X-2 \| CMA \|/);
    expect(md).toContain("| Rules inspected | 2 |");
    expect(md).toContain("33(a) · p. 40");
  });
});
