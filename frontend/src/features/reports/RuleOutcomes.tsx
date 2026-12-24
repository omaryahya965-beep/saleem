// Results page, secondary layer (FLOW redesign, D249). The heavy «regulatory coverage» table and «rules this ad was
// checked against» block are gone; what stays (D240 honesty) is light and secondary:
//  - HonestyNotice: one calm line under the verdict when the result is incomplete (partial coverage, rules not
//    evaluated or needing human review, relevant authorities without approved rules, sector mismatch).
//  - RuleOutcomes («what was checked»): one collapsed section with the counts, the content read, the authorities
//    considered, the per-rule lists and the technical details.
import { Link } from "@tanstack/react-router";
import { ChevronDown, Info, Layers } from "lucide-react";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui";
import { useI18n, type TKey } from "@/i18n";
import type { ReportBundle } from "@/lib/api/data";
import { ruleLinkProps } from "@/lib/rules/links";
import { cn } from "@/lib/utils";
import {
  coverageGaps,
  reasonKey,
  ruleOutcomeCounts,
  runAuthorityNotes,
  type CoverageView,
} from "./model";

type T = ReturnType<typeof useI18n>["t"];

export function coverageOf(bundle: ReportBundle): CoverageView | null {
  const run = bundle.run;
  if (!run?.coverage || typeof run.coverage !== "object") return null;
  const cov = run.coverage as Partial<CoverageView>;
  if (cov.status !== "complete" && cov.status !== "partial") return null;
  return cov as CoverageView;
}

function stateLabel(t: T, state: string) {
  const [name, arg] = state.split(":");
  if (name === "analyzed" && arg) {
    const [n, m] = arg.split("/");
    return t("report2.state.analyzed", { n: n ?? "0", m: m ?? "0" });
  }
  if (name === "batch_failed") return t("report2.state.batch_failed", { n: arg ?? "1" });
  const key = `report2.state.${name}` as TKey;
  const text = t(key);
  return text === key ? state : text;
}

/** D211: a report of a personal advertisement (a version without an organisation). */
const isPersonalReport = (b: ReportBundle) => Boolean(b.submission) && !b.submission.org_id;

export const CHECKED_ID = "what-was-checked";

/** Opens the collapsed «what was checked» section and scrolls to it. */
export function openWhatWasChecked() {
  const el = document.getElementById(CHECKED_ID) as HTMLDetailsElement | null;
  if (!el) return;
  el.open = true;
  el.scrollIntoView({ behavior: "smooth", block: "start" });
}

/** The honest, light notice under the verdict. Renders nothing when the analysis was complete. */
export function HonestyNotice({ bundle }: { bundle: ReportBundle }) {
  const { t } = useI18n();
  const coverage = coverageOf(bundle);
  const gaps = coverageGaps(coverage);
  const counts = ruleOutcomeCounts(bundle.ruleChecks);
  const notes = runAuthorityNotes(bundle.run?.step_outputs);
  const lines: { key: string; text: ReactNode }[] = [];
  if (coverage?.status === "partial")
    lines.push({
      key: "partial",
      text: t("flow.honesty.partial", {
        list: gaps.length
          ? gaps.map((g) => t(`report2.modality.${g.modality}` as TKey)).join("، ")
          : t("flow.honesty.partOfContent"),
      }),
    });
  const parts = [
    counts.not_evaluated && t("flow.honesty.notEvaluated", { n: counts.not_evaluated }),
    counts.needs_human_review && t("flow.honesty.needsReview", { n: counts.needs_human_review }),
    counts.unable_to_verify && t("flow.honesty.unable", { n: counts.unable_to_verify }),
  ].filter(Boolean);
  if (parts.length)
    lines.push({
      key: "incomplete",
      text: (
        <span data-testid="outcomes-incomplete">
          {t("flow.honesty.incomplete", { parts: parts.join("، ") })}
        </span>
      ),
    });
  if (notes.gaps.length)
    lines.push({
      key: "gaps",
      text: (
        <span data-testid="coverage-gaps">
          {t("flow.honesty.gaps", {
            list: notes.gaps.map((a) => t(`authority.name.${a}` as TKey)).join("، "),
          })}
        </span>
      ),
    });
  if (notes.mismatch.length)
    lines.push({
      key: "mismatch",
      text: (
        <span data-testid="sector-mismatch">
          {t("flow.honesty.mismatch", {
            detected: notes.mismatch.map((s) => t(`ws.sector.${s}` as TKey)).join("، "),
          })}
        </span>
      ),
    });
  if (!lines.length) return null;
  return (
    <div
      role="note"
      data-testid="coverage-banner"
      className="flex items-start gap-3 rounded-md border border-amber/25 bg-amber-bg/50 px-4 py-3 text-sm"
    >
      <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-amber-text" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {coverage?.status === "partial" && (
          <p className="font-bold text-amber-text">{t("report2.coverage_partial")}</p>
        )}
        {lines.map((l) => (
          <p key={l.key} className="text-fg">
            {l.text}
          </p>
        ))}
        <button
          type="button"
          onClick={openWhatWasChecked}
          className="min-h-6 self-start text-xs font-medium text-green underline-offset-4 hover:underline"
        >
          {t("flow.honesty.seeChecked")}
        </button>
      </div>
    </div>
  );
}

/** Kept for older imports: the coverage notice is now part of HonestyNotice. */
export const CoverageBanner = HonestyNotice;

/** «What was checked»: one collapsed section, secondary to the issues. */
export function RuleOutcomes({ bundle }: { bundle: ReportBundle }) {
  const { t, lang, formatDate } = useI18n();
  const checks = bundle.ruleChecks;
  const counts = ruleOutcomeCounts(checks);
  const coverage = coverageOf(bundle);
  const notes = runAuthorityNotes(bundle.run?.step_outputs);
  const run = bundle.run;
  const version = (run as { rulebook_version_id?: string | null } | null)?.rulebook_version_id;
  const rule = (ruleId: string) => bundle.rulesById.get(ruleId);
  const title = (ruleId: string) => {
    const r = rule(ruleId);
    return r ? (lang === "en" ? r.title_en : r.title_ar) : ruleId;
  };
  const reason = (code: string | null) => {
    const { key, signal, code: dup } = reasonKey(code);
    if (dup) return t(key, { code: dup });
    return t(key, signal ? { signal: t(`report2.signal.${signal}` as TKey) } : undefined);
  };
  const packs = coverage?.packs ?? [];
  const companyFindings = bundle.findings.filter(
    (f) =>
      f.rule_code.startsWith("INT-") ||
      (f.citation as { internal_policy?: boolean })?.internal_policy,
  );
  const draftExcluded =
    !isPersonalReport(bundle) && checks.some((c) => c.reason_code === "draft_excluded");
  const model = [run?.llm_model, run?.asr_model].filter(Boolean).join(" · ");

  const list = (
    outcome: "not_applicable" | "unable_to_verify" | "not_evaluated" | "needs_human_review",
    heading: string,
    testId: string,
  ) => {
    const rows = checks.filter(
      (c) => c.outcome === outcome && c.reason_code !== "reviewer_checklist",
    );
    if (!rows.length) return null;
    return (
      <SubSection testId={testId} title={`${heading} (${rows.length})`}>
        <ul className="flex flex-col gap-2 text-sm">
          {rows.map((c) => {
            const r = rule(c.rule_id);
            const link = r ? ruleLinkProps(r.code, { version }) : null;
            return (
              <li key={c.id} className="flex flex-col gap-0.5">
                {link ? (
                  <Link
                    {...link}
                    className="font-medium text-fg underline-offset-4 hover:underline"
                  >
                    <bdi>{title(c.rule_id)}</bdi>
                  </Link>
                ) : (
                  <span className="font-medium text-fg">
                    <bdi>{title(c.rule_id)}</bdi>
                  </span>
                )}
                <span className="text-xs text-fg-muted">{reason(c.reason_code)}</span>
              </li>
            );
          })}
        </ul>
      </SubSection>
    );
  };

  const chips: { label: string; n: number; tone?: string }[] = [
    { label: t("engine.outcomes.passed"), n: counts.passed, tone: "text-ready" },
    { label: t("engine.outcomes.failed"), n: counts.failed, tone: counts.failed ? "text-red" : "" },
    {
      label: t("engine.outcomes.review"),
      n: counts.needs_human_review,
      tone: counts.needs_human_review ? "text-amber-text" : "",
    },
    {
      label: t("engine.outcomes.notEvaluated"),
      n: counts.not_evaluated,
      tone: counts.not_evaluated ? "text-amber-text" : "",
    },
    { label: t("engine.outcomes.unable"), n: counts.unable_to_verify },
    { label: t("engine.outcomes.notApplicable"), n: counts.not_applicable },
  ];

  return (
    <details
      id={CHECKED_ID}
      data-testid="what-was-checked"
      className="group scroll-mt-24 rounded-lg border border-border bg-surface"
    >
      <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-4 sm:px-5 [&::-webkit-details-marker]:hidden">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-sunken text-fg-muted">
          <Layers aria-hidden="true" className="size-4" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span id="rule-outcomes" className="font-bold text-fg">
            {t("engine.outcomes.title")}
          </span>
          <span className="text-xs text-fg-muted">
            {checks.length
              ? t("flow.checked.summary", {
                  passed: counts.passed,
                  failed: counts.failed,
                  total: checks.length - counts.not_applicable,
                })
              : t("engine.outcomes.body")}
          </span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className="size-5 shrink-0 text-fg-muted transition-transform group-open:rotate-180"
        />
      </summary>

      <div className="flex flex-col gap-5 border-t border-border px-4 py-4 sm:px-5">
        <p className="text-sm text-fg-muted">{t("engine.outcomes.body")}</p>
        {checks.length > 0 && (
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3" data-testid="outcome-counts">
            {chips.map((c) => (
              <div key={c.label} className="rounded-md bg-sunken px-3 py-2">
                <dt className="text-xs text-fg-muted">{c.label}</dt>
                <dd className={cn("tabular text-lg font-bold text-fg", c.tone)}>
                  <bdi>{c.n}</bdi>
                </dd>
              </div>
            ))}
          </dl>
        )}

        {coverage && coverage.items.length > 0 && (
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-bold text-fg">{t("flow.checked.content")}</h3>
            <ul className="flex flex-wrap gap-1.5 text-xs">
              {coverage.items.map((i) => {
                const bad = coverageGaps({ ...coverage, items: [i] }).length > 0;
                return (
                  <li
                    key={i.modality}
                    className={cn(
                      "rounded-full border px-2.5 py-1",
                      bad ? "border-amber/40 bg-amber-bg text-amber-text" : "border-border text-fg",
                    )}
                  >
                    {t(`report2.modality.${i.modality}` as TKey)}: {stateLabel(t, i.state)}
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {notes.authorities.length > 0 && (
          <div className="flex flex-col gap-2" data-testid="run-coverage">
            <h3 className="text-sm font-bold text-fg">{t("flow.checked.authorities")}</h3>
            <p className="text-xs text-fg-muted">{t("flow.checked.authoritiesNote")}</p>
            <ul className="flex flex-wrap gap-1.5 text-xs">
              {[...notes.authorities]
                .sort((a, b) => Number(b.relevant) - Number(a.relevant))
                .map((a) => (
                  <li
                    key={a.authority}
                    data-testid={`run-authority-${a.authority}`}
                    data-status={a.status}
                    className={cn(
                      "rounded-full border px-2.5 py-1",
                      a.status === "evaluated"
                        ? "border-green/30 bg-green-bg/60 text-ready"
                        : a.relevant && a.status !== "not_applicable"
                          ? "border-amber/40 bg-amber-bg text-amber-text"
                          : "border-border text-fg-muted",
                    )}
                  >
                    {t(`authority.name.${a.authority}` as TKey)} ·{" "}
                    {t(`coverageRun.status.${a.status}` as TKey)}
                  </li>
                ))}
            </ul>
          </div>
        )}

        {draftExcluded && (
          <p
            data-testid="draft-cta"
            className="flex flex-wrap items-center gap-x-2 rounded-md bg-sunken px-3 py-2 text-xs text-fg"
          >
            {t("report2.draftCtaBody")}
            <Link to="/rules" className="font-medium text-green underline-offset-4 hover:underline">
              {t("report2.draftCtaAction")}
            </Link>
          </p>
        )}

        <div className="flex flex-col gap-2">
          {list("needs_human_review", t("engine.outcomes.reviewList"), "review-list")}
          {list("not_evaluated", t("engine.outcomes.notEvaluatedList"), "not-evaluated-list")}
          {list("unable_to_verify", t("engine.outcomes.unableList"), "unable-list")}
          {list("not_applicable", t("engine.outcomes.notApplicableList"), "not-applicable-list")}
          {packs.length > 0 && (
            <SubSection
              testId="packs-applied"
              title={`${t("engine.outcomes.packs")} (${packs.length})`}
            >
              <ul className="flex flex-col gap-1.5 text-sm">
                {packs.map((p) => (
                  <li key={p.code} className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <bdi dir="ltr" className="font-mono text-xs font-bold text-fg">
                      {p.code}
                    </bdi>
                    <span className="text-xs text-fg">
                      {t("engine.outcomes.packReason", {
                        reason: t(`report2.packReason.${p.reason}` as TKey),
                      })}
                    </span>
                    {p.include_drafts && (
                      <Badge variant="neutral" className="h-5 text-[11px]">
                        {t("report2.packDrafts")}
                      </Badge>
                    )}
                    <span className="text-[11px] text-fg-muted">
                      {t("report2.packCounts", { a: p.applicable, n: p.not_applicable })}
                    </span>
                  </li>
                ))}
              </ul>
            </SubSection>
          )}
          {!isPersonalReport(bundle) && (
            <SubSection
              testId="company-rules-applied"
              title={`${t("engine.outcomes.company")} (${companyFindings.length})`}
            >
              {companyFindings.length ? (
                <ul className="flex flex-col gap-1.5 text-sm">
                  {companyFindings.map((cf) => (
                    <li key={cf.id} className="flex flex-col">
                      <bdi dir="ltr" className="font-mono text-xs font-bold">
                        {cf.rule_code}
                      </bdi>
                      <span className="text-xs text-fg" dir="auto">
                        {lang === "en" ? cf.explanation_en || cf.explanation_ar : cf.explanation_ar}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-fg-muted">{t("engine.outcomes.companyNone")}</p>
              )}
            </SubSection>
          )}
        </div>

        <dl className="grid gap-x-6 gap-y-1 border-t border-border pt-4 text-xs sm:grid-cols-3">
          <div>
            <dt className="text-fg-muted">{t("report.factDate")}</dt>
            <dd className="text-fg">
              {bundle.submission
                ? formatDate(bundle.submission.analyzed_at ?? bundle.submission.created_at, true)
                : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-fg-muted">{t("report.factRulebook")}</dt>
            <dd className="text-fg">
              <bdi dir="ltr">{bundle.rulebookVersion ?? "—"}</bdi>
            </dd>
          </div>
          <div>
            <dt className="text-fg-muted">{t("report.factModel")}</dt>
            <dd className="text-fg">
              <bdi dir="ltr">{model || "—"}</bdi>
            </dd>
          </div>
        </dl>
      </div>
    </details>
  );
}

function SubSection({
  testId,
  title,
  children,
}: {
  testId: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <details data-testid={testId} className="group/sub rounded-md border border-border px-3 py-2">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-medium text-fg [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronDown
          aria-hidden="true"
          className="size-4 shrink-0 text-fg-muted transition-transform group-open/sub:rotate-180"
        />
      </summary>
      <div className="pt-2 pb-1">{children}</div>
    </details>
  );
}
