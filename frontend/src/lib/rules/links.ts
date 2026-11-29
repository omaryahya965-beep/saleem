// Stable rule deep links (REG). Every surface that mentions a rule (results page, review workspace, landing, the
// rulebook itself) links through these helpers so a rule always opens the same way, in every rulebook context:
//
//   /rules/<CODE>                 the rule in the rulebook the visitor is in (public, individual or organisation)
//   /rules/<CODE>?v=<version id>  the rule exactly as a historic report used it (its rulebook_version_id)
//
// Company (INT-*) rules are private to one organisation and are not in the public rulebook: `ruleHref` never returns a
// public link for them (use `companyRuleHref`, which points to the organisation's own page and is guarded there).
// Unknown, archived or removed codes still produce a link; the rule page shows a calm "not in the current rulebook"
// state instead of an error.

/** Prefix of organisation-private (internal policy) rule codes. */
export const COMPANY_RULE_PREFIX = "INT-";

const CODE_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Trimmed rule code, or null when it is empty or not a rule code (spaces, slashes, quotes…). Case is kept. */
export function normalizeRuleCode(code: string | null | undefined): string | null {
  if (typeof code !== "string") return null;
  const c = code.trim();
  return CODE_RE.test(c) ? c : null;
}

/** True for organisation-private company rules (INT-*), whatever the case. */
export function isCompanyRuleCode(code: string | null | undefined): boolean {
  return typeof code === "string" && code.trim().toUpperCase().startsWith(COMPANY_RULE_PREFIX);
}

/** A rulebook version id usable in a link (a UUID), else undefined. */
export function normalizeVersionId(v: unknown): string | undefined {
  return typeof v === "string" && UUID_RE.test(v.trim()) ? v.trim().toLowerCase() : undefined;
}

export interface RuleLinkOptions {
  /**
   * The rulebook version the rule was used in (`analysis_runs.rulebook_version_id` of a report). Pass it from any
   * historic report so the link shows the rule as that report applied it, not as it reads today.
   */
  version?: string | null;
}

/** Props for TanStack `<Link {...ruleLinkProps(code)}>`; null when the code has no public rulebook page. */
export function ruleLinkProps(
  code: string | null | undefined,
  opts: RuleLinkOptions = {},
): { to: "/rules/$code"; params: { code: string }; search: { v?: string } } | null {
  const c = normalizeRuleCode(code);
  if (!c || isCompanyRuleCode(c)) return null;
  const v = normalizeVersionId(opts.version);
  return { to: "/rules/$code", params: { code: c }, search: v ? { v } : {} };
}

/** The stable URL of a rule (`/rules/SAMA-ADV-01`, `?v=` for a historic version); null for INT-* or invalid codes. */
export function ruleHref(
  code: string | null | undefined,
  opts: RuleLinkOptions = {},
): string | null {
  const p = ruleLinkProps(code, opts);
  if (!p) return null;
  const path = `/rules/${encodeURIComponent(p.params.code)}`;
  return p.search.v ? `${path}?v=${p.search.v}` : path;
}

/** Absolute shareable URL (for copy-link buttons). */
export function ruleShareUrl(
  code: string | null | undefined,
  origin: string,
  opts: RuleLinkOptions = {},
): string | null {
  const h = ruleHref(code, opts);
  return h ? `${origin.replace(/\/+$/, "")}${h}` : null;
}

/**
 * Where a company (INT-*) rule lives: the active organisation's company-rules page (route guard + RLS decide access).
 * Never a public URL. Null for codes that are not company rules.
 */
export function companyRuleHref(code: string | null | undefined): "/company-rules" | null {
  return isCompanyRuleCode(code) && normalizeRuleCode(code) ? "/company-rules" : null;
}

/** The official reference a rule should open: the URL actually verified, else the cited one; http(s) only. */
export function officialSourceHref(rule: {
  source_verified_url?: string | null;
  source_url?: string | null;
}): string | null {
  for (const u of [rule.source_verified_url, rule.source_url]) {
    if (typeof u === "string" && /^https?:\/\/[^\s]+$/i.test(u.trim())) return u.trim();
  }
  return null;
}
