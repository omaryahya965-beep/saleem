// Shared rulebook presentation: status badge, coverage table, rule browser (search, filters, authority groups),
// rule detail window and the loading/error/empty states. The three rulebooks compose these; none of them decides a
// rule's status (lib/rules/status.ts does).
import { ChevronDown, ExternalLink, Landmark, RotateCcw, Search, SearchX } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { ApiErrorState } from "@/components/feedback/ApiErrorState";
import {
  Badge,
  Button,
  Dialog,
  EmptyState,
  Input,
  Select,
  Skeleton,
  StatusChip,
} from "@/components/ui";
import { useI18n, type TKey } from "@/i18n";
import type { CoverageRow } from "@/lib/rules/coverage";
import {
  EFFECTIVE_STATUSES,
  effectiveSeverity,
  isEvaluated,
  statusHintKey,
  statusLabelKey,
  statusTone,
  type EffectiveStatus,
} from "@/lib/rules/status";
import { cn } from "@/lib/utils";
import { AUTHORITY_ORDER, SECTOR_ORDER, searchText, type RuleView } from "./enrich";
import { applicabilityLines } from "./model";
import type { RulebookData } from "./useRulebookData";

/** Where the rulebook is shown: decides what is displayed and which actions exist, never the data. */
export type RulebookContext = "public" | "personal" | "organization";

export function useLabels() {
  const { t, lang } = useI18n();
  return useMemo(
    () => ({
      authority: (a: string) => {
        const k = `rb.authority.${a}` as TKey;
        const v = t(k);
        return v === k ? a : v;
      },
      sector: (s: string) => {
        const k = `rb.sector.${s}` as TKey;
        const v = t(k);
        return v === k ? s : v;
      },
      status: (s: EffectiveStatus) => t(statusLabelKey(s)),
      title: (r: RuleView) => (lang === "en" ? r.title.en : r.title.ar),
      summary: (r: RuleView) => (lang === "en" ? (r.summary.en ?? r.summary.ar) : r.summary.ar),
      sourceTitle: (r: RuleView) =>
        r.source
          ? lang === "en"
            ? (r.source.title.en ?? r.source.title.ar)
            : r.source.title.ar
          : "",
    }),
    [t, lang],
  );
}

export function StatusBadge({
  status,
  className,
}: {
  status: EffectiveStatus;
  className?: string;
}) {
  const { t } = useI18n();
  return (
    <Badge variant={statusTone(status)} className={className}>
      {t(statusLabelKey(status))}
    </Badge>
  );
}

/** Loading, error (with retry) and empty states shared by every rulebook; renders children when there are rules. */
export function RulebookStates({ data, children }: { data: RulebookData; children: ReactNode }) {
  const { t } = useI18n();
  if (data.isError)
    return (
      <ApiErrorState title={t("rb.state.errorTitle")} error={data.error} onRetry={data.refetch} />
    );
  if (data.isPending)
    return (
      // D242: the placeholder reserves the page height so the footer does not jump when the rules arrive (CLS).
      <div
        className="flex min-h-[100dvh] flex-col gap-3"
        aria-busy="true"
        aria-label={t("rb.state.loading")}
      >
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-20 w-full rounded-lg" />
        ))}
      </div>
    );
  if (data.isEmpty)
    return (
      <EmptyState
        icon={<SearchX />}
        title={t("rb.state.emptyTitle")}
        body={t("rb.state.emptyBody")}
        action={
          <Button variant="secondary" icon={<RotateCcw />} onClick={data.refetch}>
            {t("rb.state.retry")}
          </Button>
        }
      />
    );
  return <>{children}</>;
}

/** One honest line: what is applied, advisory and only listed today (counts from the rows on screen). */
export function CoverageSummary({ totals }: { totals: RulebookData["totals"] }) {
  const { t } = useI18n();
  return (
    <p className="text-sm text-fg-muted" data-testid="coverage-summary">
      {t("rb.coverage.summary", {
        applied: totals.applied,
        illustrative: totals.illustrative,
        advisory: totals.advisory,
        notApplied: totals.notApplied,
      })}
    </p>
  );
}

/** Per authority: applied / advisory / not yet applied. Highlighted authorities are listed first and marked. */
export function CoverageTable({
  rows,
  highlight = [],
  highlightLabel,
  caption,
}: {
  rows: CoverageRow[];
  highlight?: string[];
  highlightLabel?: string;
  caption: string;
}) {
  const { t } = useI18n();
  const label = useLabels();
  const sorted = useMemo(
    () =>
      [...rows].sort(
        (a, b) => Number(highlight.includes(b.authority)) - Number(highlight.includes(a.authority)),
      ),
    [rows, highlight],
  );
  return (
    <div className="overflow-hidden rounded-lg border border-border bg-surface">
      <table className="w-full border-collapse text-sm" data-testid="coverage-table">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-sunken/60 text-xs text-fg-muted">
          <tr>
            <th scope="col" className="px-3 py-2.5 text-start font-medium sm:px-4">
              {t("rb.coverage.authority")}
            </th>
            <th scope="col" className="w-[22%] px-2 py-2.5 text-center font-medium">
              {t("rb.coverage.applied")}
            </th>
            <th scope="col" className="w-[18%] px-2 py-2.5 text-center font-medium">
              {t("rb.coverage.advisory")}
            </th>
            <th scope="col" className="w-[20%] px-2 py-2.5 text-center font-medium">
              {t("rb.coverage.notApplied")}
            </th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => {
            const mine = highlight.includes(r.authority);
            return (
              <tr
                key={r.authority}
                className={cn("border-t border-border", mine && "bg-green-bg/40")}
                data-testid={`coverage-${r.authority}`}
              >
                <th scope="row" className="px-3 py-3 text-start font-medium text-fg sm:px-4">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span>{label.authority(r.authority)}</span>
                    {mine && highlightLabel && <Badge variant="green">{highlightLabel}</Badge>}
                  </span>
                </th>
                <td className="px-2 py-3 text-center">
                  <span
                    className={cn("tabular font-bold", r.applied ? "text-ready" : "text-fg-muted")}
                  >
                    {r.applied}
                  </span>
                  {r.illustrative > 0 && (
                    <span className="block text-[11px] leading-tight text-fg-muted">
                      {t("rb.coverage.illustrativeOf", { n: r.illustrative })}
                    </span>
                  )}
                </td>
                <td
                  className={cn(
                    "tabular px-2 py-3 text-center font-bold",
                    r.advisory ? "text-warning" : "text-fg-muted",
                  )}
                >
                  {r.advisory}
                </td>
                <td className="tabular px-2 py-3 text-center text-fg-muted">{r.notApplied}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** What each status means for an analysis (shown behind a disclosure). */
export function StatusLegend() {
  const { t } = useI18n();
  const shown: EffectiveStatus[] = [
    "applied",
    "applied_illustrative",
    "advisory",
    "system",
    "legal_review",
    "draft",
    "archived",
  ];
  return (
    <details className="group rounded-lg border border-border bg-surface px-4 py-3 text-sm">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-medium text-fg outline-none focus-visible:ring-2 focus-visible:ring-focus">
        {t("rb.legend.title")}
        <ChevronDown
          aria-hidden="true"
          className="size-4 shrink-0 text-fg-muted transition-transform group-open:rotate-180"
        />
      </summary>
      <dl className="mt-3 grid gap-x-4 gap-y-2.5 sm:grid-cols-[minmax(0,200px)_1fr]">
        {shown.map((s) => (
          <div key={s} className="contents">
            <dt>
              <StatusBadge status={s} />
            </dt>
            <dd className="text-fg-muted">{t(statusHintKey(s))}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

function SourceLine({ rule, verification = true }: { rule: RuleView; verification?: boolean }) {
  const { t } = useI18n();
  const label = useLabels();
  if (!rule.source) return <span className="text-fg-muted">{t("rb.detail.noSource")}</span>;
  const title = label.sourceTitle(rule) || t("rb.detail.officialSource");
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      {rule.source.url ? (
        <a
          href={rule.source.url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-green hover:underline"
        >
          <span dir="auto">{title}</span>
          <ExternalLink aria-hidden="true" className="size-3 shrink-0" />
          <span className="sr-only">{t("rb.detail.opensNewTab")}</span>
        </a>
      ) : (
        <span dir="auto">{title}</span>
      )}
      {verification && rule.source.verification && (
        <Badge variant="outline">{t(`rb.verification.${rule.source.verification}` as TKey)}</Badge>
      )}
    </span>
  );
}

export function RuleCard({ rule, onOpen }: { rule: RuleView; onOpen: (r: RuleView) => void }) {
  const { t } = useI18n();
  const label = useLabels();
  const summary = label.summary(rule);
  return (
    <article
      className="flex flex-col gap-2 rounded-md border border-border bg-surface p-3.5 sm:p-4"
      data-testid={`rule-${rule.code}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Badge mono>{rule.code}</Badge>
        <StatusBadge status={rule.status} />
        {isEvaluated(rule.status) && rule.status !== "system" && (
          <StatusChip
            tone={
              effectiveSeverity(rule.status, rule.severity) === "violation"
                ? "violation"
                : "warning"
            }
            size="sm"
            className="ms-auto"
          >
            {t(`rb.severity.${effectiveSeverity(rule.status, rule.severity)}` as TKey)}
          </StatusChip>
        )}
      </div>
      <h3 className="font-bold leading-snug text-fg" dir="auto">
        {label.title(rule)}
      </h3>
      {summary && (
        <p className="line-clamp-2 text-sm text-fg-muted" dir="auto">
          {summary}
        </p>
      )}
      <div className="flex flex-col gap-2 text-xs sm:flex-row sm:items-center sm:justify-between">
        <SourceLine rule={rule} />
        <Button
          size="sm"
          variant="secondary"
          className="self-start sm:self-auto"
          onClick={() => onOpen(rule)}
        >
          {t("rb.card.details")}
        </Button>
      </div>
    </article>
  );
}

const NO_PRIORITY: string[] = [];

type StatusFilter = "all" | "evaluated" | EffectiveStatus;

/**
 * Search, filters and the rules grouped under their authority (a group opens on click; searching or choosing an
 * authority opens the matching groups). Filters only browse the rulebook: they never change what an analysis checks.
 */
export function RuleBrowser({
  rules,
  initialQuery = "",
  onOpen,
  heading,
  priority = NO_PRIORITY,
}: {
  rules: RuleView[];
  initialQuery?: string;
  onOpen: (r: RuleView) => void;
  heading?: ReactNode;
  /** Authorities listed first (the organisation's sector). */
  priority?: string[];
}) {
  const { t } = useI18n();
  const label = useLabels();
  const [q, setQ] = useState(initialQuery);
  const [authority, setAuthority] = useState("all");
  const [sector, setSector] = useState("all");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const present = useMemo(() => {
    const a = new Set(rules.map((r) => r.authority));
    const s = new Set(rules.map((r) => r.sector));
    const st = new Set(rules.map((r) => r.status));
    return {
      authorities: AUTHORITY_ORDER.filter((x) => a.has(x)) as string[],
      sectors: SECTOR_ORDER.filter((x) => s.has(x)) as string[],
      statuses: EFFECTIVE_STATUSES.filter((x) => st.has(x)),
    };
  }, [rules]);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return rules.filter((r) => {
      if (authority !== "all" && r.authority !== authority) return false;
      if (sector !== "all" && r.sector !== sector) return false;
      if (status === "evaluated" && !isEvaluated(r.status)) return false;
      if (status !== "all" && status !== "evaluated" && r.status !== status) return false;
      if (
        term &&
        !searchText(r, [label.authority(r.authority), label.sector(r.sector)]).includes(term)
      )
        return false;
      return true;
    });
  }, [rules, q, authority, sector, status, label]);

  const groups = useMemo(() => {
    const by = new Map<string, RuleView[]>();
    for (const r of filtered) by.set(r.authority, [...(by.get(r.authority) ?? []), r]);
    const rank = (a: string) => {
      const i = (AUTHORITY_ORDER as readonly string[]).indexOf(a);
      const p = priority.indexOf(a);
      return p !== -1 ? p - 100 : i === -1 ? 99 : i;
    };
    // Within a group, rules the engine evaluates come first.
    const order = (r: RuleView) => EFFECTIVE_STATUSES.indexOf(r.status);
    return [...by.entries()]
      .sort((x, y) => rank(x[0]) - rank(y[0]))
      .map(([code, list]) => ({
        code,
        rules: [...list].sort((a, b) => order(a) - order(b) || a.code.localeCompare(b.code)),
        evaluated: list.filter((r) => isEvaluated(r.status)).length,
      }));
  }, [filtered, priority]);

  const searching = q.trim() !== "" || authority !== "all";
  const isOpen = (code: string) => searching || expanded.has(code);
  const toggle = (code: string) =>
    setExpanded((cur) => {
      const next = new Set(cur);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  const filtering = q !== "" || authority !== "all" || sector !== "all" || status !== "all";

  return (
    <section className="flex flex-col gap-4" aria-labelledby="rb-browser-title">
      {heading}
      <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-3.5 sm:p-4">
        <label className="relative block">
          <span className="sr-only">{t("rb.filter.search")}</span>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute start-3.5 top-1/2 size-4.5 -translate-y-1/2 text-fg-muted"
          />
          <Input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("rb.filter.searchPlaceholder")}
            className="ps-10"
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-3">
          <FilterSelect
            id="rb-authority"
            label={t("rb.filter.authority")}
            value={authority}
            onChange={setAuthority}
            options={[
              ["all", t("rb.filter.allAuthorities")],
              ...present.authorities.map((a) => [a, label.authority(a)] as [string, string]),
            ]}
          />
          <FilterSelect
            id="rb-sector"
            label={t("rb.filter.sector")}
            value={sector}
            onChange={setSector}
            options={[
              ["all", t("rb.filter.allSectors")],
              ...present.sectors.map((s) => [s, label.sector(s)] as [string, string]),
            ]}
          />
          <FilterSelect
            id="rb-status"
            label={t("rb.filter.status")}
            value={status}
            onChange={(v) => setStatus(v as StatusFilter)}
            options={[
              ["all", t("rb.filter.allStatuses")],
              ["evaluated", t("rb.filter.evaluated")],
              ...present.statuses.map((s) => [s, label.status(s)] as [string, string]),
            ]}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-fg-muted">
          <span aria-live="polite">
            {t("rb.filter.showing", { shown: filtered.length, total: rules.length })}
          </span>
          {filtering && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setQ("");
                setAuthority("all");
                setSector("all");
                setStatus("all");
              }}
            >
              {t("rb.filter.reset")}
            </Button>
          )}
        </div>
        <p className="text-xs text-fg-muted">{t("rb.filter.browseOnly")}</p>
      </div>

      {filtered.length === 0 ? (
        <EmptyState icon={<SearchX />} title={t("rb.filter.noResults")} />
      ) : (
        <div className="flex flex-col gap-3" data-testid="rule-results">
          {groups.map((g) => {
            const open = isOpen(g.code);
            return (
              <section
                key={g.code}
                data-testid={`rule-group-${g.code}`}
                className={cn(
                  "overflow-hidden rounded-lg border bg-surface",
                  open ? "border-green/30" : "border-border",
                )}
              >
                <h3>
                  <button
                    type="button"
                    aria-expanded={open}
                    aria-controls={`rule-group-panel-${g.code}`}
                    onClick={() => toggle(g.code)}
                    data-testid={`rule-group-toggle-${g.code}`}
                    className="flex w-full items-center gap-3 px-3.5 py-3 text-start outline-none hover:bg-sunken/40 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus sm:px-5"
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-green-bg text-green [&_svg]:size-4.5">
                      <Landmark aria-hidden="true" />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="font-bold text-fg">{label.authority(g.code)}</span>
                      <span className="text-xs text-fg-muted">
                        {t("rb.group.counts", { total: g.rules.length, evaluated: g.evaluated })}
                      </span>
                    </span>
                    <ChevronDown
                      aria-hidden="true"
                      className={cn(
                        "size-5 shrink-0 text-fg-muted transition-transform",
                        open && "rotate-180",
                      )}
                    />
                  </button>
                </h3>
                {open && (
                  <div
                    id={`rule-group-panel-${g.code}`}
                    className="flex flex-col gap-2.5 border-t border-border bg-sunken/30 p-2.5 sm:p-3"
                  >
                    {g.rules.map((r) => (
                      <RuleCard key={r.id} rule={r} onOpen={onOpen} />
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </section>
  );
}

function FilterSelect({
  id,
  label,
  value,
  onChange,
  options,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: [string, string][];
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-xs font-medium text-fg-muted">
        {label}
      </label>
      <Select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </Select>
    </div>
  );
}

function DetailRow({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 border-t border-border pt-3 first:border-t-0 first:pt-0">
      <dt className="text-xs font-semibold text-fg-muted">{term}</dt>
      <dd className="text-sm leading-relaxed text-fg">{children}</dd>
    </div>
  );
}

/** Arabic-only database text, marked as such in the English interface. */
function ArabicText({ children }: { children: string }) {
  const { t, lang } = useI18n();
  return (
    <>
      <span dir="rtl" lang="ar" className="block whitespace-pre-line">
        {children}
      </span>
      {lang === "en" && (
        <span className="mt-1 block text-xs text-fg-muted">{t("rb.detail.arabicOnly")}</span>
      )}
    </>
  );
}

/**
 * The rule window. Every field comes from the database; a missing field reads «غير متوفر» or is hidden, never a
 * made-up default. The public context shows no internal configuration (pack, check keys, model instructions).
 */
export function RuleDetailDialog({
  rule,
  context,
  onClose,
  actions,
}: {
  rule: RuleView | null;
  context: RulebookContext;
  onClose: () => void;
  actions?: ReactNode;
}) {
  const { t, lang, formatDate } = useI18n();
  const label = useLabels();
  const tt = t as (k: TKey, v?: Record<string, string | number>) => string;
  const na = <span className="text-fg-muted">{t("rb.detail.notAvailable")}</span>;
  const app = rule ? applicabilityLines(rule.applicability, tt) : [];
  const how = rule
    ? rule.checkMode
      ? t(`rb.checkMode.${rule.checkMode}` as TKey)
      : rule.checkKind
        ? t(`rb.checkKind.${rule.checkKind}` as TKey)
        : null
    : null;
  return (
    <Dialog
      open={Boolean(rule)}
      onOpenChange={(open) => !open && onClose()}
      title={rule ? label.title(rule) : ""}
      description={rule ? `${rule.code} · ${label.authority(rule.authority)}` : ""}
      className="sm:max-w-2xl"
      footer={
        <>
          {actions}
          <Button variant="secondary" onClick={onClose}>
            {t("rb.detail.close")}
          </Button>
        </>
      }
    >
      {rule && (
        <dl className="flex flex-col gap-3" data-testid="rule-detail">
          <DetailRow term={t("rb.detail.status")}>
            <span className="flex flex-col gap-1.5">
              <span className="flex flex-wrap items-center gap-2">
                <StatusBadge status={rule.status} />
                {isEvaluated(rule.status) && rule.status !== "system" && (
                  <span className="text-xs text-fg-muted">
                    {t("rb.detail.maxSeverity", {
                      s: t(`rb.severity.${effectiveSeverity(rule.status, rule.severity)}` as TKey),
                    })}
                  </span>
                )}
              </span>
              <span className="text-fg-muted">{t(statusHintKey(rule.status))}</span>
            </span>
          </DetailRow>
          <DetailRow term={t("rb.detail.requirement")}>
            {label.summary(rule) ? <span dir="auto">{label.summary(rule)}</span> : na}
          </DetailRow>
          <DetailRow term={t("rb.detail.reference")}>
            <span className="flex flex-col gap-1">
              <SourceLine rule={rule} />
              {rule.articleRef && (
                <span>
                  {t("rb.detail.article")} <bdi>{rule.articleRef}</bdi>
                </span>
              )}
              {rule.sourceDate && (
                <span className="text-xs text-fg-muted">
                  {t("rb.detail.sourceDate")} <bdi>{rule.sourceDate}</bdi>
                </span>
              )}
              {rule.citationScope === "homepage" && (
                <span className="text-xs text-warning">{t("rb.detail.homepageOnly")}</span>
              )}
            </span>
          </DetailRow>
          {rule.officialTextAr && (
            <DetailRow term={t("rb.detail.officialText")}>
              <ArabicText>{rule.officialTextAr}</ArabicText>
            </DetailRow>
          )}
          <DetailRow term={t("rb.detail.applicability")}>
            {rule.applicabilityAr ? (
              <ArabicText>{rule.applicabilityAr}</ArabicText>
            ) : app.length ? (
              app.map((l) => (
                <span key={l} className="block">
                  {l}
                </span>
              ))
            ) : (
              na
            )}
          </DetailRow>
          <DetailRow term={t("rb.detail.howChecked")}>{how ?? na}</DetailRow>
          {rule.evidencePolicyAr && (
            <DetailRow term={t("rb.detail.evidence")}>
              <ArabicText>{rule.evidencePolicyAr}</ArabicText>
            </DetailRow>
          )}
          <DetailRow term={t("rb.detail.legalReview")}>
            {rule.legalReviewedAt
              ? t("rb.detail.legalReviewedOn", { d: formatDate(rule.legalReviewedAt) })
              : t("rb.detail.notLegallyReviewed")}
          </DetailRow>
          {context === "organization" && rule.packName && (
            <DetailRow term={t("rb.detail.pack")}>
              <span dir="auto">{lang === "en" ? rule.packName.en : rule.packName.ar}</span>
              <span className="block text-xs text-fg-muted">{label.sector(rule.sector)}</span>
            </DetailRow>
          )}
        </dl>
      )}
    </Dialog>
  );
}
