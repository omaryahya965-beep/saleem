// FLOW redesign of the results page (D249): issues most important first, where each appeared, the exact rule link,
// what to do, honesty kept light (advisory, evidence status, incompleteness), checklist under the issues.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/i18n";
import ar from "@/i18n/ar.json";
import flowAr from "@/i18n/modules/flow.ar.json";
import engineAr from "@/i18n/modules/engine.ar.json";
import type { Finding, ReportBundle } from "@/lib/api/data";
import {
  highlightSpans,
  prioritize,
  ruleOutcomeCounts,
  runAuthorityNotes,
  toIssueViews,
  whereOf,
} from "@/features/reports/model";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    children,
    to,
    params,
    search,
    ...rest
  }: {
    children: ReactNode;
    to: string;
    params?: Record<string, string>;
    search?: Record<string, string>;
  }) => {
    let href = to.replace(/\$(\w+)/g, (_, k: string) => params?.[k] ?? "");
    const q = new URLSearchParams(search ?? {}).toString();
    if (q) href += `?${q}`;
    return (
      <a href={href} {...(rest as object)}>
        {children}
      </a>
    );
  },
}));
const { IssueList } = await import("@/features/reports/IssueList");
const { HonestyNotice } = await import("@/features/reports/RuleOutcomes");

const finding = (o: Partial<Finding>): Finding =>
  ({
    id: "f",
    rule_code: "SAMA-ADV-01",
    rule_id: null,
    severity: "warning",
    finding_type: "potential_risk",
    evidence_type: "caption",
    evidence_text: null,
    explanation_ar: "x",
    explanation_en: "x",
    fix_ar: "أصلح",
    fix_en: "fix",
    t_start: null,
    t_end: null,
    status: "open",
    advisory: false,
    evidence_status: "verified",
    evidence_frame_id: null,
    location: null,
    citation: null,
    rule_draft: false,
    missing_information_ar: null,
    carried_from_finding_id: null,
    ...o,
  }) as Finding;

describe("results model helpers", () => {
  it("puts violations first, then verified evidence before unverified, then non-advisory", () => {
    const g = (key: string, severity: "violation" | "warning", ev: string, advisory = false) => ({
      key,
      severity,
      time: null,
      members: [{ evidence_status: ev, advisory }],
    });
    const out = prioritize([
      g("w-unverified", "warning", "unverified"),
      g("w-advisory", "warning", "verified", true),
      g("w-verified", "warning", "verified"),
      g("v", "violation", "unverified"),
    ]);
    expect(out.map((x) => x.key)).toEqual(["v", "w-verified", "w-advisory", "w-unverified"]);
  });
  it("says where a finding appeared", () => {
    expect(whereOf({ evidence_type: "transcript" }).kind).toBe("speech");
    expect(whereOf({ evidence_type: "frame", location: { modality: "on_screen_text" } }).kind).toBe(
      "screen",
    );
    expect(whereOf({ evidence_type: "frame" }).kind).toBe("visual");
    expect(whereOf({ evidence_type: "caption", location: { page: 3 } })).toEqual({
      kind: "page",
      page: 3,
    });
    expect(whereOf({ evidence_type: "metadata" }).kind).toBe("details");
  });
  it("highlights quoted evidence once, without overlaps", () => {
    const spans = highlightSpans("خصم مضمون اليوم فقط", [
      { id: "a", quote: "مضمون", severity: "violation" },
      { id: "b", quote: "خصم مضمون", severity: "warning" },
      { id: "c", quote: "غير موجود", severity: "warning" },
    ]);
    expect(spans.filter((s) => s.id).map((s) => s.id)).toEqual(["a"]);
    expect(spans.map((s) => s.text).join("")).toBe("خصم مضمون اليوم فقط");
  });
  it("never counts not_evaluated or needs_human_review as passed; checklist is separate", () => {
    const c = ruleOutcomeCounts([
      { outcome: "passed", reason_code: null },
      { outcome: "not_evaluated", reason_code: null },
      { outcome: "needs_human_review", reason_code: null },
      { outcome: "unable_to_verify", reason_code: "reviewer_checklist" },
    ]);
    expect(c).toMatchObject({ passed: 1, not_evaluated: 1, needs_human_review: 1, checklist: 1 });
    expect(c.unable_to_verify).toBe(0);
  });
  it("reads relevant authority gaps and sector mismatch from the run", () => {
    const n = runAuthorityNotes({
      authorities: {
        selected_sector: "cosmetics",
        sector_mismatch: ["healthcare"],
        authorities: [
          { authority: "SFDA", status: "insufficient_coverage", relevant: true },
          { authority: "CMA", status: "not_applicable", relevant: false },
        ],
      },
    });
    expect(n.gaps).toEqual(["SFDA"]);
    expect(n.mismatch).toEqual(["healthcare"]);
  });
});

function renderIssues(findings: Finding[], extra: Partial<Parameters<typeof IssueList>[0]> = {}) {
  const rulesById = new Map([
    ["r1", { code: "SAMA-ADV-01", title_ar: "الوضوح وعدم المبالغة", title_en: "Clarity" }],
    [
      "w",
      {
        code: "SA-SALE-009",
        title_ar: "سجل الأسعار",
        title_en: "x",
        evidence_policy_ar: "يطلب المراجع سجل الأسعار",
      },
    ],
  ]) as unknown as ReportBundle["rulesById"];
  const issues = toIssueViews(findings, new Map(), "ar", new Map(), {
    rulesById,
    sources: new Map(),
  });
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nProvider initialLang="ar">
        <IssueList
          findings={findings}
          issues={issues}
          ws={null}
          selectedId={null}
          onSelect={() => {}}
          submissionId="s1"
          ruleVersion="11111111-2222-3333-4444-555555555555"
          checklist={[]}
          rulesById={rulesById}
          {...extra}
        />
      </I18nProvider>
    </QueryClientProvider>,
  );
}

describe("issue list", () => {
  it("shows the most important issue first, where it appeared, the exact rule link and what to do", () => {
    renderIssues([
      finding({
        id: "w1",
        severity: "warning",
        evidence_text: "أفضل منتج",
        explanation_ar: "مبالغة",
      }),
      finding({
        id: "v1",
        rule_id: "r1",
        severity: "violation",
        evidence_type: "transcript",
        evidence_text: "ربح مضمون",
        explanation_ar: "وعد بعائد مضمون",
        fix_ar: "احذف كلمة مضمون",
        t_start: 12,
        advisory: true,
        evidence_status: "unverified",
      }),
    ]);
    const cards = screen.getAllByTestId("finding-group");
    expect(cards[0]).toHaveAttribute("data-severity", "violation");
    const first = within(cards[0]!);
    expect(first.getByText("وعد بعائد مضمون")).toBeInTheDocument();
    expect(first.getByText(flowAr.flow.where.speech)).toBeInTheDocument();
    expect(first.getByText(/^0?0:12$/)).toBeInTheDocument();
    expect(first.getByText("ربح مضمون")).toBeInTheDocument();
    expect(first.getByTestId("rule-link")).toHaveAttribute(
      "href",
      "/rules/SAMA-ADV-01?v=11111111-2222-3333-4444-555555555555",
    );
    expect(first.getByText("احذف كلمة مضمون")).toBeInTheDocument();
    expect(first.getByTestId("finding-advisory")).toHaveTextContent(
      engineAr.engine.finding.advisory,
    );
    expect(first.getByTestId("finding-evidence")).toHaveTextContent(
      engineAr.engine.finding.evidence.unverified,
    );
  });
  it("company policies never link to the public rulebook", () => {
    renderIssues([finding({ id: "i1", rule_code: "INT-ACME-01", evidence_text: "نص" })]);
    expect(screen.queryByTestId("rule-link")).toBeNull();
    expect(screen.getByText(flowAr.flow.issues.companyPolicy)).toBeInTheDocument();
  });
  it("shows the calm empty state and the reviewer checklist under the issues", () => {
    renderIssues([], {
      checklist: [
        { id: 1, rule_id: "w", outcome: "unable_to_verify", reason_code: "reviewer_checklist" },
      ] as unknown as ReportBundle["ruleChecks"],
    });
    expect(screen.getByTestId("no-findings")).toHaveTextContent(flowAr.flow.issues.emptyTitle);
    const list = screen.getByTestId("reviewer-checklist");
    expect(list).toHaveTextContent("سجل الأسعار");
    expect(list).toHaveTextContent("يطلب المراجع سجل الأسعار");
  });
});

describe("honesty notice", () => {
  it("is silent for a complete analysis and speaks up when rules were not evaluated", () => {
    const base = {
      findings: [],
      run: { coverage: { status: "complete", items: [] }, step_outputs: null },
      ruleChecks: [{ id: 1, rule_id: "r", outcome: "passed", reason_code: null }],
      rulesById: new Map(),
    };
    const { container, rerender } = render(
      <I18nProvider initialLang="ar">
        <HonestyNotice bundle={base as unknown as ReportBundle} />
      </I18nProvider>,
    );
    expect(container).toBeEmptyDOMElement();
    rerender(
      <I18nProvider initialLang="ar">
        <HonestyNotice
          bundle={
            {
              ...base,
              ruleChecks: [
                ...base.ruleChecks,
                { id: 2, rule_id: "x", outcome: "not_evaluated", reason_code: null },
              ],
            } as unknown as ReportBundle
          }
        />
      </I18nProvider>,
    );
    expect(screen.getByTestId("outcomes-incomplete")).toHaveTextContent("1 لم تُقيَّم");
    expect(ar.report2.coverage_partial).toBeTruthy();
  });
});
