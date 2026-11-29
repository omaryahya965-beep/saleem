import { Link } from "@tanstack/react-router";
import { AlertTriangle, BookOpen, FileText, Info, Layers, ShieldCheck } from "lucide-react";
import { Badge, Button } from "@/components/ui";
import { useI18n, type TKey } from "@/i18n";
import type { ReportBundle } from "@/lib/api/data";
import { coverageGaps, reasonKey, type CoverageView } from "./model";

type CheckRow = ReportBundle["ruleChecks"][number];

function outcomeCounts(checks: CheckRow[]) {
  // D234: not_evaluated (the model did not evaluate the rule) and needs_human_review are never counted as passed.
  const m = {
    passed: 0,
    failed: 0,
    needs_human_review: 0,
    unable_to_verify: 0,
    not_evaluated: 0,
    not_applicable: 0,
  };
  for (const c of checks) {
    const o = c.outcome as keyof typeof m;
    if (o in m) m[o]++;
  }
  return m;
}

export function coverageOf(bundle: ReportBundle): CoverageView | null {
  const run = bundle.run;
  if (!run?.coverage || typeof run.coverage !== "object") return null;
  const cov = run.coverage as Partial<CoverageView>;
  if (cov.status !== "complete" && cov.status !== "partial") return null;
  return cov as CoverageView;
}

function stateLabel(t: (k: TKey, v?: Record<string, string | number>) => string, state: string) {
  const [name, arg] = state.split(":");
  if (name === "analyzed" && arg) {
    const [n, m] = arg.split("/");
    return t("report2.state.analyzed", { n: n ?? "0", m: m ?? "0" });
  }
  if (name === "batch_failed") return t("report2.state.batch_failed", { n: arg ?? "1" });
  return t(`report2.state.${name}` as TKey);
}

/** D211: a report of a personal advertisement (a version without an organisation). */
const isPersonalReport = (b: ReportBundle) => Boolean(b.submission) && !b.submission.org_id;

/** Coverage banner (first thing above the findings) and the draft-rules call to action. */
export function CoverageBanner({ bundle }: { bundle: ReportBundle }) {
  const { t } = useI18n();
  const coverage = coverageOf(bundle);
  // D211: personal reports explain draft coverage in the authorities panel (no workspace owner to enable drafts).
  const draftExcluded =
    !isPersonalReport(bundle) && bundle.ruleChecks.some((c) => c.reason_code === "draft_excluded");
  if (!coverage && !draftExcluded) return null;
  const gaps = coverageGaps(coverage);
  return (
    <div className="flex flex-col gap-3">
      {coverage && (
        <div
          role="status"
          data-testid="coverage-banner"
          className={
            coverage.status === "partial"
              ? "rounded-md border border-amber/30 bg-amber-bg px-4 py-3 text-sm"
              : "flex items-center gap-2 rounded-md border border-border bg-surface px-4 py-3 text-sm"
          }
        >
          {coverage.status === "partial" ? (
            <>
              <p className="flex items-center gap-2 font-bold text-amber-text">
                <AlertTriangle aria-hidden="true" className="size-4 shrink-0" />
                {t("report2.coverage_partial")}
              </p>
              <p className="mt-1 text-fg">{t("report2.coveragePartialBody")}</p>
              <ul className="mt-2 list-inside list-disc text-fg">
                {gaps.map((g) => (
                  <li key={g.modality}>
                    {t(`report2.modality.${g.modality}` as TKey)}: {stateLabel(t, g.state)}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <>
              <ShieldCheck aria-hidden="true" className="size-4 text-green" />
              <span className="font-medium text-fg">{t("report2.coverage_complete")}</span>
            </>
          )}
        </div>
      )}
      {draftExcluded && (
        <div
          data-testid="draft-cta"
          className="flex flex-col gap-2 rounded-md border border-border bg-sunken px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between"
        >
          <div>
            <p className="font-bold text-fg">{t("report2.draftCtaTitle")}</p>
            <p className="mt-1 text-fg-muted">{t("report2.draftCtaBody")}</p>
          </div>
          <Button asChild size="sm" variant="secondary" icon={<BookOpen />}>
            <Link to="/rules" search={{ q: undefined }}>
              {t("report2.draftCtaAction")}
            </Link>
          </Button>
        </div>
      )}
    </div>
  );
}

/** Per-rule outcomes: packs applied, company policies, rules needing review, not evaluated, excluded (D240). */
export function RuleOutcomes({ bundle }: { bundle: ReportBundle }) {
  const { t, lang } = useI18n();
  const checks = bundle.ruleChecks;
  const counts = outcomeCounts(checks);
  const title = (ruleId: string) => {
    const r = bundle.rulesById.get(ruleId);
    return r ? `${r.code} · ${lang === "en" ? r.title_en : r.title_ar}` : ruleId;
  };
  const reason = (code: string | null) => {
    const { key, signal, code: dup } = reasonKey(code);
    if (dup) return t(key, { code: dup });
    return t(key, signal ? { signal: t(`report2.signal.${signal}` as TKey) } : undefined);
  };
  const checklist = checks.filter((c) => c.reason_code === "reviewer_checklist");
  const policy = (ruleId: string) =>
    (bundle.rulesById.get(ruleId) as { evidence_policy_ar?: string | null } | undefined)
      ?.evidence_policy_ar ?? null;
  const packs = coverageOf(bundle)?.packs ?? [];
  // Company (INT-*) policies that produced findings in this run.
  const companyFindings = bundle.findings.filter(
    (f) =>
      f.rule_code.startsWith("INT-") ||
      (f.citation as { internal_policy?: boolean })?.internal_policy,
  );

  const list = (
    outcome: "not_applicable" | "unable_to_verify" | "not_evaluated" | "needs_human_review",
    heading: string,
    testId: string,
    open = false,
  ) => {
    const rows = checks.filter(
      (c) => c.outcome === outcome && c.reason_code !== "reviewer_checklist",
    );
    if (!rows.length) return null;
    return (
      <details
        data-testid={testId}
        className="rounded-lg border border-border bg-surface px-4 py-3"
        open={open}
      >
        <summary className="cursor-pointer font-bold text-fg">
          {heading} ({rows.length})
        </summary>
        <ul className="mt-3 flex flex-col gap-2 text-sm">
          {rows.map((c) => (
            <li
              key={c.id}
              className="flex flex-col gap-0.5 border-b border-border/40 pb-1.5 last:border-b-0"
            >
              <span className="font-medium text-fg">
                <bdi>{title(c.rule_id)}</bdi>
              </span>
              <span className="text-xs text-fg-muted">{reason(c.reason_code)}</span>
            </li>
          ))}
        </ul>
      </details>
    );
  };

  const incomplete = counts.not_evaluated + counts.needs_human_review + counts.unable_to_verify > 0;
  const explanation = (f: (typeof companyFindings)[number]) =>
    lang === "en" ? f.explanation_en || f.explanation_ar : f.explanation_ar;

  return (
    <section
      aria-labelledby="rule-outcomes"
      className="flex flex-col gap-4 border-t border-border pt-6"
    >
      <div className="flex flex-col gap-1">
        <h2 id="rule-outcomes" className="flex items-center gap-2 text-xl font-bold text-fg">
          <Layers className="size-5 text-green" />
          {t("engine.outcomes.title")}
        </h2>
        <p className="text-xs text-fg-muted">{t("engine.outcomes.body")}</p>
      </div>

      {checks.length > 0 && (
        <div className="flex flex-wrap gap-2 text-xs" data-testid="outcome-counts">
          <Badge variant="inverse">
            {t("engine.outcomes.failed")}: <bdi className="ms-1 font-bold">{counts.failed}</bdi>
          </Badge>
          <Badge variant="green">
            {t("engine.outcomes.passed")}: <bdi className="ms-1 font-bold">{counts.passed}</bdi>
          </Badge>
          {counts.needs_human_review > 0 && (
            <Badge variant="amber">
              {t("engine.outcomes.review")}:{" "}
              <bdi className="ms-1 font-bold">{counts.needs_human_review}</bdi>
            </Badge>
          )}
          <Badge variant="amber">
            {t("engine.outcomes.unable")}:{" "}
            <bdi className="ms-1 font-bold">{counts.unable_to_verify}</bdi>
          </Badge>
          {counts.not_evaluated > 0 && (
            <Badge variant="outline">
              {t("engine.outcomes.notEvaluated")}:{" "}
              <bdi className="ms-1 font-bold">{counts.not_evaluated}</bdi>
            </Badge>
          )}
          <Badge variant="outline">
            {t("engine.outcomes.notApplicable")}:{" "}
            <bdi className="ms-1 font-bold">{counts.not_applicable}</bdi>
          </Badge>
        </div>
      )}
      {incomplete && (
        <p
          className="flex items-start gap-2 text-xs text-amber-text"
          data-testid="outcomes-incomplete"
        >
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
          {t("engine.outcomes.incompleteNotice")}
        </p>
      )}

      {packs.length > 0 && (
        <details
          data-testid="packs-applied"
          className="rounded-lg border border-border bg-surface px-4 py-3"
        >
          <summary className="flex cursor-pointer items-center gap-2 font-bold text-fg">
            <ShieldCheck className="size-4 text-green" />
            {t("engine.outcomes.packs")} ({packs.length})
          </summary>
          <ul className="mt-3 grid gap-2.5 text-sm sm:grid-cols-2">
            {packs.map((p) => (
              <li
                key={p.code}
                className="flex flex-col gap-1 rounded-md border border-border bg-sunken/30 p-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-fg">
                    <bdi dir="ltr">{p.code}</bdi>
                  </span>
                  {p.include_drafts && (
                    <Badge variant="neutral" className="text-[10px]">
                      {t("report2.packDrafts")}
                    </Badge>
                  )}
                </div>
                <span className="text-xs font-medium text-fg">
                  {t("engine.outcomes.packReason", {
                    reason: t(`report2.packReason.${p.reason}` as TKey),
                  })}
                </span>
                <span className="text-[11px] text-fg-muted">
                  {t("report2.packCounts", { a: p.applicable, n: p.not_applicable })}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {!isPersonalReport(bundle) && (
        <details
          data-testid="company-rules-applied"
          className="rounded-lg border border-border bg-surface px-4 py-3"
          open={companyFindings.length > 0}
        >
          <summary className="flex cursor-pointer items-center gap-2 font-bold text-fg">
            <FileText className="size-4 text-green" />
            {t("engine.outcomes.company")} ({companyFindings.length})
          </summary>
          <div className="mt-3 flex flex-col gap-2 text-sm">
            {companyFindings.length > 0 ? (
              <ul className="flex flex-col gap-2">
                {companyFindings.map((cf) => (
                  <li
                    key={cf.id}
                    className="flex flex-col gap-1 rounded-md border border-border bg-sunken/30 p-2.5"
                  >
                    <div className="flex items-center gap-2">
                      <Badge mono>{cf.rule_code}</Badge>
                      <Badge variant="neutral">{t("engine.outcomes.companyPolicy")}</Badge>
                    </div>
                    {explanation(cf) && (
                      <p className="text-xs leading-relaxed text-fg" dir="auto">
                        {explanation(cf)}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-fg-muted">{t("engine.outcomes.companyNone")}</p>
            )}
          </div>
        </details>
      )}

      {checklist.length > 0 && (
        <details
          data-testid="reviewer-checklist"
          className="rounded-lg border border-border bg-surface px-4 py-3"
          open
        >
          <summary className="flex cursor-pointer items-center gap-2 font-bold text-fg">
            <Info className="size-4 text-amber-text" />
            {t("engine.outcomes.checklist")} ({checklist.length})
          </summary>
          <ul className="mt-3 flex flex-col gap-2 text-sm">
            {checklist.map((c) => (
              <li
                key={c.id}
                className="flex flex-col gap-1 rounded-md border border-border bg-amber-bg/20 p-2.5"
              >
                <span className="font-medium text-fg">
                  ☐ <bdi>{title(c.rule_id)}</bdi>
                </span>
                {policy(c.rule_id) && (
                  <span className="text-xs text-fg-muted">
                    {t("engine.outcomes.evidenceNeeded", { policy: policy(c.rule_id)! })}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}

      {list("needs_human_review", t("engine.outcomes.reviewList"), "review-list", true)}
      {list("not_evaluated", t("engine.outcomes.notEvaluatedList"), "not-evaluated-list")}
      {list("unable_to_verify", t("engine.outcomes.unableList"), "unable-list")}
      {list("not_applicable", t("engine.outcomes.notApplicableList"), "not-applicable-list")}
    </section>
  );
}
