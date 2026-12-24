// Results page issues (FLOW redesign, D249). One card per claim (grouped, D176), most important first. Each card
// answers, in order: what the issue is, where it appeared (quote, time, frame, page), which rule (authority, short
// name, deep link to the exact rule) and what to do. Honesty marks (advisory rule, evidence status, draft rule) stay
// visible but secondary. Organisation review answers (respond_finding) live inside the card, as before.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  ArrowUpLeft,
  Check,
  ChevronDown,
  CircleCheck,
  ExternalLink,
  FileText,
  History,
  Image as ImageIcon,
  ListChecks,
  Mic,
  ScanText,
  Tag,
  Wand2,
} from "lucide-react";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { Badge, Button, Textarea, toast, type IssueView } from "@/components/ui";
import { formatClock, useI18n, type TKey } from "@/i18n";
import type { Finding, RuleCheck, Rule } from "@/lib/api/data";
import { qk } from "@/lib/api/hooks";
import {
  COMMENT_REQUIRED,
  REVIEWER_ACTIONS,
  UPLOADER_ACTIONS,
  respondFinding,
  rk,
  useResponses,
  type FindingResponse,
  type ResponseAction,
} from "@/lib/api/review";
import { companyRuleHref, isCompanyRuleCode, ruleLinkProps } from "@/lib/rules/links";
import { usePreflightText } from "@/features/review/model";
import { cn } from "@/lib/utils";
import {
  groupFindings,
  groupStatus,
  matchesFilter,
  type FindingGroup,
  type ReviewFilter,
} from "./grouping";
import { prioritize, whereOf, type WhereKind } from "./model";
import type { WorkspaceContext } from "./workspace";
import { responderSide } from "./workspace";

type GroupF = Finding & { status?: string | null };

const FILTERS: ReviewFilter[] = [
  "all",
  "violations",
  "warnings",
  "unanswered",
  "needs_correction",
  "needs_evidence",
  "confirmed",
  "not_applicable",
  "resolved",
];

const WHERE_ICON: Record<WhereKind, ReactNode> = {
  speech: <Mic aria-hidden="true" />,
  screen: <ScanText aria-hidden="true" />,
  visual: <ImageIcon aria-hidden="true" />,
  caption: <FileText aria-hidden="true" />,
  page: <FileText aria-hidden="true" />,
  text: <FileText aria-hidden="true" />,
  details: <Tag aria-hidden="true" />,
};

export function IssueList({
  findings,
  issues,
  ws,
  selectedId,
  onSelect,
  submissionId,
  ruleVersion,
  checklist,
  rulesById,
}: {
  findings: Finding[];
  issues: IssueView[];
  ws: WorkspaceContext | null;
  selectedId: string | null;
  onSelect: (issueId: string) => void;
  submissionId: string;
  /** The run's rulebook version: rule links open the rule as this report applied it. */
  ruleVersion: string | null;
  /** Rules that need a document or a reviewer check (reviewer_checklist). */
  checklist: RuleCheck[];
  rulesById: Map<string, Rule>;
}) {
  const { t, tn, lang } = useI18n();
  const responses = useResponses(ws && ws.promotion.org_id ? ws.version.id : null);
  const [filter, setFilter] = useState<ReviewFilter>("all");
  const refs = useRef(new Map<string, HTMLElement>());
  const groups = useMemo(() => prioritize(groupFindings(findings as GroupF[])), [findings]);
  const byId = useMemo(() => new Map(issues.map((i) => [i.id, i])), [issues]);
  const side = ws ? responderSide(ws) : null;
  const org = Boolean(ws?.promotion.org_id);
  const history = responses.data ?? [];
  const reviewed = (g: FindingGroup) =>
    g.members.every((m) =>
      history.some((r) => r.finding_id === m.id && r.actor_role === "reviewer"),
    );
  const answeredByUploader = (g: FindingGroup) =>
    g.members.every(
      (m) =>
        history.some((r) => r.finding_id === m.id && r.actor_role === "uploader") ||
        (m.status ?? "open") !== "open",
    );
  const answered = side === "uploader" ? answeredByUploader : reviewed;
  const visible = groups.filter((g) => matchesFilter(g, filter, answered));
  const done = groups.filter(answered).length;
  const nextUnanswered = groups.find((g) => !answered(g));
  const violations = groups.filter((g) => g.severity === "violation").length;

  return (
    <section
      aria-labelledby="issues-title"
      className="flex flex-col gap-4"
      data-testid="findings-workspace"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h2 id="issues-title" className="text-xl font-bold text-fg">
            {groups.length ? t("flow.issues.title") : t("flow.issues.titleNone")}
          </h2>
          {groups.length > 0 && (
            <p className="text-sm text-fg-muted">
              {tn("flow.issues.count", groups.length)}
              {violations > 0 && ` · ${tn("count.violations", violations)}`}
              {groups.length - violations > 0 &&
                ` · ${tn("count.warnings", groups.length - violations)}`}
            </p>
          )}
        </div>
        {org && groups.length > 0 && (
          <div className="flex items-center gap-3">
            <div className="flex flex-col gap-1" data-testid="review-progress">
              <span className="text-xs font-medium text-fg-muted">
                {t(
                  side === "uploader"
                    ? "ws.findings.progressAnswered"
                    : "ws.findings.progressReviewed",
                  { done, total: groups.length },
                )}
              </span>
              <span
                className="h-1.5 w-36 overflow-hidden rounded-full bg-sunken"
                role="progressbar"
                aria-label={t(
                  side === "uploader"
                    ? "ws.findings.progressAnswered"
                    : "ws.findings.progressReviewed",
                  { done, total: groups.length },
                )}
                aria-valuemin={0}
                aria-valuemax={groups.length}
                aria-valuenow={done}
              >
                <span
                  className="block h-full rounded-full bg-green transition-[width]"
                  style={{ width: `${(done / groups.length) * 100}%` }}
                />
              </span>
            </div>
            {side && nextUnanswered && (
              <Button
                size="sm"
                variant="secondary"
                icon={<ListChecks />}
                onClick={() => {
                  setFilter("all");
                  requestAnimationFrame(() =>
                    refs.current
                      .get(nextUnanswered.key)
                      ?.scrollIntoView({ behavior: "smooth", block: "center" }),
                  );
                }}
              >
                {t("ws.findings.nextUnanswered")}
              </Button>
            )}
          </div>
        )}
      </div>

      {org && groups.length > 2 && (
        <div
          role="toolbar"
          aria-label={t("ws.findings.filters")}
          className="-mt-1 flex flex-wrap gap-1.5"
        >
          {FILTERS.map((f) => {
            const n = groups.filter((g) => matchesFilter(g, f, answered)).length;
            if (n === 0 && f !== "all" && f !== filter) return null;
            return (
              <button
                key={f}
                type="button"
                aria-pressed={filter === f}
                onClick={() => setFilter(f)}
                className={cn(
                  "inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors",
                  filter === f
                    ? "border-ink bg-ink text-white"
                    : "border-border bg-surface text-fg hover:bg-sunken",
                )}
              >
                {t(`ws.filter.${f}` as TKey)}
                <span className="tabular opacity-70">{n}</span>
              </button>
            );
          })}
        </div>
      )}

      {groups.length === 0 ? (
        <div
          className="flex items-start gap-4 rounded-lg border border-green/20 bg-green-bg/50 p-5"
          data-testid="no-findings"
        >
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-green text-white">
            <CircleCheck aria-hidden="true" className="size-5" />
          </span>
          <div className="flex flex-col gap-1">
            <p className="font-bold text-fg">{t("flow.issues.emptyTitle")}</p>
            <p className="text-sm text-fg-muted">{t("flow.issues.emptyBody")}</p>
          </div>
        </div>
      ) : visible.length === 0 ? (
        <p className="rounded-md border border-dashed border-border p-4 text-sm text-fg-muted">
          {t("ws.findings.noneForFilter")}
        </p>
      ) : (
        <ol className="flex flex-col gap-4">
          {visible.map((g) => (
            <li
              key={g.key}
              ref={(el) => void (el ? refs.current.set(g.key, el) : refs.current.delete(g.key))}
              className="scroll-mt-24"
            >
              <IssueCard
                n={groups.indexOf(g) + 1}
                group={g}
                issues={g.members.map((m) => byId.get(m.id)).filter(Boolean) as IssueView[]}
                history={history.filter((r) => g.members.some((m) => m.id === r.finding_id))}
                side={side}
                ws={ws}
                org={org}
                selectedId={selectedId}
                onSelect={onSelect}
                submissionId={submissionId}
                ruleVersion={ruleVersion}
              />
            </li>
          ))}
        </ol>
      )}

      {checklist.length > 0 && (
        <div
          className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-4"
          data-testid="reviewer-checklist"
        >
          <p className="flex items-center gap-2 text-sm font-bold text-fg">
            <ListChecks aria-hidden="true" className="size-4 text-amber-text" />
            {t("flow.issues.checklistTitle")}
          </p>
          <ul className="flex flex-col gap-1.5 text-sm">
            {checklist.map((c) => {
              const r = rulesById.get(c.rule_id) as
                (Rule & { evidence_policy_ar?: string | null }) | undefined;
              return (
                <li key={c.id} className="flex flex-col">
                  <span className="text-fg">
                    <bdi>{r ? (lang === "en" ? r.title_en : r.title_ar) : c.rule_id}</bdi>
                  </span>
                  {r?.evidence_policy_ar && (
                    <span className="text-xs text-fg-muted">
                      {t("engine.outcomes.evidenceNeeded", { policy: r.evidence_policy_ar })}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}

function RuleLink({
  code,
  version,
  children,
}: {
  code: string;
  version: string | null;
  children: ReactNode;
}) {
  const cls =
    "inline-flex items-center gap-1 font-medium text-green underline-offset-4 hover:underline";
  if (isCompanyRuleCode(code)) {
    const to = companyRuleHref(code);
    return to ? (
      <Link to={to} className={cls}>
        {children}
      </Link>
    ) : null;
  }
  const p = ruleLinkProps(code, { version });
  return p ? (
    <Link {...p} className={cls} data-testid="rule-link">
      {children}
    </Link>
  ) : null;
}

function IssueCard({
  n,
  group: g,
  issues,
  history,
  side,
  ws,
  org,
  selectedId,
  onSelect,
  submissionId,
  ruleVersion,
}: {
  n: number;
  group: FindingGroup<GroupF>;
  issues: IssueView[];
  history: FindingResponse[];
  side: "uploader" | "reviewer" | null;
  ws: WorkspaceContext | null;
  org: boolean;
  selectedId: string | null;
  onSelect: (id: string) => void;
  submissionId: string;
  ruleVersion: string | null;
}) {
  const { t, formatDate } = useI18n();
  const qc = useQueryClient();
  const errText = usePreflightText();
  const [allPlaces, setAllPlaces] = useState(false);
  const [more, setMore] = useState(false);
  const [action, setAction] = useState<ResponseAction | null>(null);
  const [comment, setComment] = useState("");
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const lead = issues[0];
  const status = groupStatus(g);
  const lastReviewer = [...history].reverse().find((r) => r.actor_role === "reviewer");
  const lastUploader = [...history].reverse().find((r) => r.actor_role === "uploader");
  const respond = useMutation({
    mutationFn: async (v: { action: ResponseAction; comment: string }) => {
      // One answer for the claim = the same answer on every raw finding of the group. Together, not one after another:
      // each touches only its own finding and repeating one changes nothing, so a retry after a failure is safe.
      await Promise.all(g.members.map((m) => respondFinding(m.id, v.action, v.comment)));
    },
    onSuccess: () => {
      setSavedAt(new Date());
      setAction(null);
      setComment("");
      toast.success(t("review.responses.respondedToast"));
      if (ws) {
        void qc.invalidateQueries({ queryKey: rk.responses(ws.version.id) });
        void qc.invalidateQueries({ queryKey: ["can-submit", ws.promotion.id] });
        void qc.invalidateQueries({ queryKey: ["can-decide", ws.promotion.id] });
      }
      void qc.invalidateQueries({ queryKey: qk.report(submissionId) });
    },
    onError: (e) => toast.error(errText(e)),
  });
  if (!lead) return null;
  const actions =
    side === "reviewer" ? REVIEWER_ACTIONS : side === "uploader" ? UPLOADER_ACTIONS : [];
  const pick = (a: ResponseAction) =>
    COMMENT_REQUIRED.has(a) ? setAction(a) : respond.mutate({ action: a, comment: "" });
  const violation = g.severity === "violation";
  const advisory = g.members.some((m) => (m as { advisory?: boolean }).advisory);
  const evidenceStatus = (g.members[0] as { evidence_status?: string | null }).evidence_status;
  const missing =
    lead.v2?.findingType === "missing_required" || lead.v2?.findingType === "needs_evidence";
  const places = g.members.map((m) => ({
    m,
    issue: issues.find((x) => x.id === m.id) ?? lead,
    where: whereOf(m),
  }));
  const shown = allPlaces ? places : places.slice(0, 2);
  const internal = lead.v2?.internalPolicy || isCompanyRuleCode(g.ruleCode);
  const authority =
    lead.v2?.authority && lead.v2.authority !== "INTERNAL" ? lead.v2.authority : null;
  const selected = g.members.some((m) => m.id === selectedId);
  const hasDetails = Boolean(
    lead.v2?.articleRef ||
    lead.v2?.evidencePolicy ||
    lead.v2?.missingInformation ||
    lead.v2?.verification ||
    history.length ||
    lead.sourceName,
  );

  return (
    <article
      aria-current={selected || undefined}
      data-testid="finding-group"
      data-severity={g.severity}
      className={cn(
        "overflow-hidden rounded-lg border bg-surface transition-shadow",
        selected ? "border-ink shadow-raised" : "border-border",
      )}
    >
      <header className="flex items-start gap-3 p-4 pb-3 sm:p-5 sm:pb-3">
        <span
          aria-hidden="true"
          className={cn(
            "tabular mt-0.5 grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold",
            violation ? "bg-red text-white" : "bg-amber-bg text-amber-text",
          )}
        >
          {n}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={cn(
                "text-xs font-bold tracking-wide",
                violation ? "text-red" : "text-amber-text",
              )}
            >
              {t(`severity.${g.severity}`)}
            </span>
            {g.facet && (
              <span className="text-xs text-fg-muted">· {t(`ws.facet.${g.facet}` as TKey)}</span>
            )}
            {org && status !== "open" && (
              <Badge variant="outline" className="ms-1">
                {t(`ws.status.${status}` as TKey)}
              </Badge>
            )}
          </div>
          <h3 className="text-lg leading-snug font-bold text-fg" dir="auto">
            {lead.title}
          </h3>
        </div>
      </header>

      <div className="flex flex-col gap-4 px-4 pb-4 sm:px-5 sm:pb-5 sm:ps-16">
        {/* Where it appeared */}
        <div className="flex flex-col gap-2" aria-label={t("flow.issues.where")}>
          <p className="text-xs font-medium text-fg-muted">{t("flow.issues.where")}</p>
          {missing && !g.members.some((m) => m.evidence_text) ? (
            <p className="rounded-md bg-sunken px-3 py-2 text-sm text-fg">
              {t("flow.issues.missingFromAd")}
              {lead.v2?.missingInformation ? (
                <span className="font-medium"> — {lead.v2.missingInformation}</span>
              ) : null}
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {shown.map(({ m, issue, where }) => {
                const time = m.t_start === null ? null : Number(m.t_start);
                const label = (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-fg-muted [&_svg]:size-3.5">
                    {WHERE_ICON[where.kind]}
                    {where.kind === "page"
                      ? where.page
                        ? t("flow.where.page", { n: where.page })
                        : t("flow.where.document")
                      : t(`flow.where.${where.kind}` as TKey)}
                    {time !== null && (
                      <span className="tabular font-bold text-fg">{formatClock(time)}</span>
                    )}
                  </span>
                );
                return (
                  <li key={m.id}>
                    <button
                      type="button"
                      onClick={() => onSelect(m.id)}
                      className={cn(
                        "flex w-full items-start gap-3 rounded-md border border-transparent bg-sunken p-3 text-start transition-colors hover:border-border-strong",
                        selectedId === m.id && "border-ink",
                      )}
                    >
                      {issue.frameUrl && (
                        <img
                          src={issue.frameUrl}
                          alt={t("issue.evidenceFrame", { time: formatClock(time) })}
                          className="h-16 w-12 shrink-0 rounded-sm object-cover"
                        />
                      )}
                      <span className="flex min-w-0 flex-col gap-1">
                        {label}
                        {m.evidence_text && (
                          <q
                            dir="auto"
                            className="block text-sm leading-relaxed text-fg [quotes:none] before:content-['«'] after:content-['»'] ltr:before:content-['“'] ltr:after:content-['”']"
                          >
                            {m.evidence_text}
                          </q>
                        )}
                        {/* Heard after the visible text, so the spoken name holds what the button shows. */}
                        <span className="sr-only">
                          {time !== null
                            ? t("issue.seek", { time: formatClock(time) })
                            : t("flow.issues.showInAd")}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {places.length > 2 && (
            <button
              type="button"
              onClick={() => setAllPlaces((x) => !x)}
              className="self-start text-xs font-medium text-green underline-offset-4 hover:underline"
            >
              {allPlaces
                ? t("flow.issues.fewerPlaces")
                : t("flow.issues.morePlaces", { n: places.length - 2 })}
            </button>
          )}
        </div>

        {/* Which rule */}
        <div
          className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm"
          data-testid="citation"
        >
          {internal ? (
            <Badge variant="outline">{t("flow.issues.companyPolicy")}</Badge>
          ) : authority ? (
            <span data-testid="finding-authority">
              <Badge variant="green">{t(`authority.name.${authority}` as TKey)}</Badge>
            </span>
          ) : null}
          <span className="min-w-0 text-fg">
            <bdi>{lead.ruleTitle}</bdi>
          </span>
          <RuleLink code={g.ruleCode} version={ruleVersion}>
            {t("flow.issues.viewRule")}
            <ArrowUpLeft aria-hidden="true" className="size-3.5 ltr:-scale-x-100" />
          </RuleLink>
        </div>

        {/* What to do */}
        <div className="flex items-start gap-3 rounded-md border border-green/20 bg-green-bg/60 p-3 text-sm">
          <Wand2 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-green" />
          <p className="leading-relaxed">
            <span className="font-bold text-ready">{t("flow.issues.whatToDo")} </span>
            {lead.v2?.evidenceRequest ? (
              <span data-testid="evidence-request">{lead.v2.evidenceRequest}</span>
            ) : (
              lead.fix || t("flow.issues.noFix")
            )}
          </p>
        </div>

        {/* Secondary: honesty marks + details */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {advisory && (
            <span title={t("engine.finding.advisoryHint")} data-testid="finding-advisory">
              <Badge variant="amber">{t("engine.finding.advisory")}</Badge>
            </span>
          )}
          {(evidenceStatus === "verified" ||
            evidenceStatus === "unverified" ||
            evidenceStatus === "model_visual") && (
            <span
              title={t(`engine.finding.evidenceHint.${evidenceStatus}`)}
              data-testid="finding-evidence"
            >
              <Badge variant={evidenceStatus === "unverified" ? "amber" : "outline"}>
                {t(`engine.finding.evidence.${evidenceStatus}`)}
              </Badge>
            </span>
          )}
          {lead.v2?.draftRule && <Badge variant="outline">{t("findingType.rule_draft")}</Badge>}
          {lead.v2?.carriedFromVersion != null && (
            <Badge variant="outline">
              {t("findingType.carried", { n: lead.v2.carriedFromVersion })}
            </Badge>
          )}
          {hasDetails && (
            <button
              type="button"
              aria-expanded={more}
              onClick={() => setMore((x) => !x)}
              className="ms-auto inline-flex min-h-8 items-center gap-1 rounded-full px-2 font-medium text-fg-muted hover:bg-sunken hover:text-fg"
            >
              {more ? t("flow.issues.lessDetails") : t("flow.issues.moreDetails")}
              <ChevronDown
                aria-hidden="true"
                className={cn("size-3.5 transition-transform", more && "rotate-180")}
              />
            </button>
          )}
        </div>

        {more && (
          <dl className="grid gap-x-6 gap-y-2 rounded-md border border-border p-3 text-sm sm:grid-cols-2">
            <Detail label={t("flow.issues.ruleCode")}>
              <bdi dir="ltr" className="font-mono text-xs">
                {g.ruleCode}
              </bdi>
            </Detail>
            {lead.v2?.articleRef && (
              <Detail label={t("findingType.article")}>
                <bdi>{lead.v2.articleRef}</bdi>
              </Detail>
            )}
            {lead.sourceName && (
              <Detail label={t("flow.issues.source")}>
                {lead.sourceUrl ? (
                  <a
                    href={lead.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-green underline-offset-4 hover:underline"
                  >
                    {lead.sourceName}
                    <ExternalLink aria-hidden="true" className="size-3" />
                  </a>
                ) : (
                  lead.sourceName
                )}
              </Detail>
            )}
            {lead.v2?.verification && (
              <Detail label={t("flow.issues.sourceStatus")}>
                {t(`findingType.verification.${lead.v2.verification}` as TKey)}
              </Detail>
            )}
            {lead.v2?.findingType && (
              <Detail label={t("flow.issues.kind")}>
                {t(`findingType.${lead.v2.findingType}` as TKey)}
              </Detail>
            )}
            {lead.v2?.evidencePolicy && !lead.v2.evidenceRequest && (
              <Detail label={t("findingType.evidencePolicy")}>
                <span data-testid="evidence-policy">{lead.v2.evidencePolicy}</span>
              </Detail>
            )}
            {history.length > 0 && (
              <div className="sm:col-span-2">
                <dt className="flex items-center gap-1 text-xs text-fg-muted">
                  <History aria-hidden="true" className="size-3.5" />
                  {t("ws.findings.history", { n: history.length })}
                </dt>
                <dd>
                  <ol className="mt-1 flex flex-col gap-1.5 border-s-2 border-border ps-3 text-xs">
                    {history.map((r) => (
                      <li key={r.id}>
                        <span className="font-medium">{t(`ws.side.${r.actor_role}` as TKey)}</span>{" "}
                        · {t(`ws.response.${r.action}` as TKey)} ·{" "}
                        <span className="text-fg-muted">{formatDate(r.created_at)}</span>
                        {r.comment && (
                          <span dir="auto" className="block text-fg">
                            {r.comment}
                          </span>
                        )}
                      </li>
                    ))}
                  </ol>
                </dd>
              </div>
            )}
          </dl>
        )}

        {org && (lastUploader || lastReviewer) && (
          <div className="grid gap-2 sm:grid-cols-2">
            <ResponseSummary label={t("ws.findings.marketerResponse")} r={lastUploader} />
            <ResponseSummary label={t("ws.findings.reviewerAssessment")} r={lastReviewer} />
          </div>
        )}

        {actions.length > 0 && (
          <div
            className="flex flex-col gap-2 border-t border-border pt-3"
            data-testid="finding-actions"
          >
            <p className="text-xs font-medium text-fg-muted">
              {side === "reviewer" ? t("flow.issues.yourAssessment") : t("flow.issues.yourAnswer")}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {actions.map((a) => (
                <Button
                  key={a}
                  size="sm"
                  variant={action === a ? "primary" : "secondary"}
                  disabled={respond.isPending}
                  aria-pressed={action === a}
                  onClick={() => pick(a)}
                >
                  {t(`ws.action.${a}` as TKey)}
                </Button>
              ))}
            </div>
            {action && (
              <form
                className="flex flex-col gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (comment.trim()) respond.mutate({ action, comment });
                }}
              >
                <label className="text-sm font-medium" htmlFor={`c-${g.key}`}>
                  {t("ws.findings.explanationRequired")}
                </label>
                <Textarea
                  id={`c-${g.key}`}
                  rows={2}
                  value={comment}
                  maxLength={2000}
                  onChange={(e) => setComment(e.target.value)}
                  dir="auto"
                  autoFocus
                />
                <div className="flex gap-2">
                  <Button
                    type="submit"
                    size="sm"
                    loading={respond.isPending}
                    disabled={!comment.trim()}
                  >
                    {t("ws.findings.saveResponse")}
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setAction(null)}>
                    {t("common.cancel")}
                  </Button>
                </div>
              </form>
            )}
            {savedAt && (
              <p role="status" className="inline-flex items-center gap-1 text-xs text-green">
                <Check aria-hidden="true" className="size-3.5" />
                {t("ws.findings.saved", { time: formatDate(savedAt.toISOString()) })}
              </p>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col">
      <dt className="text-xs text-fg-muted">{label}</dt>
      <dd className="break-words text-fg">{children}</dd>
    </div>
  );
}

function ResponseSummary({ label, r }: { label: string; r: FindingResponse | undefined }) {
  const { t } = useI18n();
  return (
    <div className="rounded-md border border-border p-3 text-sm">
      <p className="text-xs font-medium text-fg-muted">{label}</p>
      {r ? (
        <>
          <p className="font-medium">{t(`ws.response.${r.action}` as TKey)}</p>
          {r.comment && (
            <p dir="auto" className="mt-0.5 text-fg">
              {r.comment}
            </p>
          )}
        </>
      ) : (
        <p className="text-fg-muted">{t("ws.findings.noResponse")}</p>
      )}
    </div>
  );
}
