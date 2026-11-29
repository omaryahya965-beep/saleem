// The rule view (side panel on wide screens, its own screen on phones). What a person needs first: the rule's title,
// its authority, whether SALEEM checks it, a short explanation and the official reference (article, page and how the
// source was verified). Everything else (official text, when it applies, how it is checked, legal review, pack) sits
// behind «More details». Deep links (lib/rules/links.ts) land here; unknown, archived, historic and company codes
// get a calm explanation instead of an error.
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  History,
  Landmark,
  Link2,
  Lock,
  SearchX,
  X,
} from "lucide-react";
import { useMemo, type ReactNode } from "react";
import { Badge, Button, IconButton, Skeleton, toast } from "@/components/ui";
import { useI18n, type TKey } from "@/i18n";
import {
  isCompanyRuleCode,
  officialSourceHref,
  ruleLinkProps,
  ruleShareUrl,
} from "@/lib/rules/links";
import { effectiveSeverity, isEvaluated, statusHintKey } from "@/lib/rules/status";
import { useRuleLookup } from "./api";
import { neighbours, statusGroup } from "./categories";
import { toRuleViews, type PackRow, type RuleView, type SourceRow } from "./enrich";
import { applicabilityLines } from "./model";
import { SourceCheckBadge, StatusBadge, useLabels, type RulebookContext } from "./parts";

export interface RuleDetailProps {
  code: string;
  /** the rule in the active rulebook, when it is there */
  rule: RuleView | null;
  /** `?v=`: the rulebook version a historic report used */
  version?: string;
  activeVersionId: string | null;
  context: RulebookContext;
  /** the list on screen (previous / next) */
  list: RuleView[];
  /** the whole active rulebook (related rules) */
  all: RuleView[];
  packs: PackRow[];
  sources: SourceRow[];
  canOpenCompanyRules: boolean;
  onClose: () => void;
  actions?: ReactNode;
}

export function RuleDetail(props: RuleDetailProps) {
  const { code, rule, version, activeVersionId, packs, sources } = props;
  const company = isCompanyRuleCode(code);
  const historic = Boolean(version && version !== activeVersionId);
  const needLookup = !company && (historic || !rule);
  const lookup = useRuleLookup(code, historic ? version : undefined, needLookup);
  const looked = useMemo(
    () => (lookup.data?.rule ? (toRuleViews([lookup.data.rule], packs, sources)[0] ?? null) : null),
    [lookup.data, packs, sources],
  );

  let body: ReactNode;
  let shown: RuleView | null = null;
  if (company) body = <CompanyRuleNotice canOpen={props.canOpenCompanyRules} />;
  else if (!needLookup) shown = rule;
  else if (lookup.isLoading) body = <DetailSkeleton />;
  else if (looked) shown = looked;
  else if (historic && rule)
    shown = rule; // that version is gone or not public: show today's rule
  else body = <NotFound />;

  return (
    <article
      className="flex flex-col gap-5"
      data-testid="rule-detail"
      aria-labelledby="rule-detail-title"
    >
      <DetailNav {...props} />
      {shown ? (
        <>
          <RuleBody
            rule={shown}
            context={props.context}
            banner={
              needLookup && looked && !historic ? (
                <Notice icon={<History />} tone="amber">
                  <ArchivedText v={lookup.data?.version?.version_label ?? ""} />
                </Notice>
              ) : historic && looked ? (
                <HistoricText
                  v={lookup.data?.version?.version_label ?? ""}
                  current={rule}
                  code={code}
                />
              ) : null
            }
            actions={props.actions}
          />
          <Related rule={shown} all={props.all} />
        </>
      ) : (
        body
      )}
    </article>
  );
}

function HistoricText({ v, current, code }: { v: string; current: RuleView | null; code: string }) {
  const { t } = useI18n();
  const link = ruleLinkProps(code);
  return (
    <Notice icon={<History />} tone="neutral">
      <span className="flex flex-col gap-1">
        <span>{t("rb.rule.historic", { v: `⁦${v}⁩` })}</span>
        {current && link ? (
          <Link {...link} className="font-medium text-green hover:underline">
            {t("rb.rule.historicCurrent")}
          </Link>
        ) : (
          <span className="text-fg-muted">{t("rb.rule.historicGone")}</span>
        )}
      </span>
    </Notice>
  );
}

function ArchivedText({ v }: { v: string }) {
  const { t } = useI18n();
  return (
    <span className="flex flex-col gap-0.5">
      <span className="font-semibold text-fg">{t("rb.rule.archivedTitle")}</span>
      <span>{t("rb.rule.archivedBody", { v: `⁦${v}⁩` })}</span>
    </span>
  );
}

function DetailNav({ code, list, onClose }: RuleDetailProps) {
  const { t } = useI18n();
  const { index, prev, next } = neighbours(list, code);
  const copy = async () => {
    const url = ruleShareUrl(code, window.location.origin);
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      toast.success(t("rb.rule.copied"));
    } catch {
      /* clipboard refused: the address bar still holds the link */
    }
  };
  const prevLink = prev ? ruleLinkProps(prev.code) : null;
  const nextLink = next ? ruleLinkProps(next.code) : null;
  return (
    <div className="flex items-center gap-1 border-b border-border pb-3">
      <Button
        size="sm"
        variant="ghost"
        className="lg:hidden"
        icon={<ArrowRight className="ltr:rotate-180" />}
        onClick={onClose}
      >
        {t("rb.rule.back")}
      </Button>
      {index >= 0 && (
        <span className="hidden text-xs text-fg-muted tabular lg:inline">
          {t("rb.rule.position", { i: index + 1, n: list.length })}
        </span>
      )}
      <span className="ms-auto flex items-center gap-0.5">
        {prevLink ? (
          <Link
            {...prevLink}
            resetScroll={false}
            aria-label={t("rb.rule.prev")}
            title={t("rb.rule.prev")}
            className="grid size-9 place-items-center rounded-full text-fg hover:bg-line/60 focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none"
          >
            <ChevronRight aria-hidden="true" className="size-5 ltr:rotate-180" />
          </Link>
        ) : null}
        {nextLink ? (
          <Link
            {...nextLink}
            resetScroll={false}
            aria-label={t("rb.rule.next")}
            title={t("rb.rule.next")}
            className="grid size-9 place-items-center rounded-full text-fg hover:bg-line/60 focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none"
          >
            <ChevronLeft aria-hidden="true" className="size-5 ltr:rotate-180" />
          </Link>
        ) : null}
        {!isCompanyRuleCode(code) && (
          <IconButton size="sm" label={t("rb.rule.copyLink")} onClick={() => void copy()}>
            <Link2 />
          </IconButton>
        )}
        <IconButton
          size="sm"
          label={t("rb.rule.close")}
          className="hidden lg:inline-flex"
          onClick={onClose}
        >
          <X />
        </IconButton>
      </span>
    </div>
  );
}

function Notice({
  icon,
  tone,
  children,
}: {
  icon: ReactNode;
  tone: "neutral" | "amber";
  children: ReactNode;
}) {
  if (!children) return null;
  return (
    <div
      className={
        "flex items-start gap-2.5 rounded-md px-3.5 py-3 text-sm [&>svg]:mt-0.5 [&>svg]:size-4 [&>svg]:shrink-0 " +
        (tone === "amber" ? "bg-warning-bg text-fg" : "bg-sunken text-fg")
      }
      data-testid="rule-notice"
    >
      {icon}
      {children}
    </div>
  );
}

function RuleBody({
  rule,
  context,
  banner,
  actions,
}: {
  rule: RuleView;
  context: RulebookContext;
  banner: ReactNode;
  actions?: ReactNode;
}) {
  const { t, lang, formatDate } = useI18n();
  const label = useLabels();
  const summary = label.summary(rule);
  const evaluated = isEvaluated(rule.status) && rule.status !== "system";
  return (
    <>
      <header className="flex flex-col gap-2.5">
        <span className="flex flex-wrap items-center gap-2 text-sm text-fg-muted">
          <span className="inline-flex items-center gap-1.5 font-medium text-fg">
            <Landmark aria-hidden="true" className="size-4 text-green" />
            {label.authority(rule.authority)}
          </span>
          <Badge mono variant="outline">
            {rule.code}
          </Badge>
        </span>
        <h2
          id="rule-detail-title"
          className="text-xl leading-snug font-bold text-fg sm:text-2xl"
          dir="auto"
        >
          {label.title(rule)}
        </h2>
      </header>
      {banner}

      <div className="flex flex-col gap-1.5 rounded-lg border border-border bg-surface p-4">
        <span className="flex flex-wrap items-center gap-2">
          <StatusBadge status={rule.status} />
          {evaluated && (
            <span className="text-xs text-fg-muted">
              {t("rb.detail.maxSeverity", {
                s: t(`rb.severity.${effectiveSeverity(rule.status, rule.severity)}` as TKey),
              })}
            </span>
          )}
        </span>
        <p className="text-sm text-fg-muted">{t(statusHintKey(rule.status))}</p>
      </div>

      {summary && (
        <section className="flex flex-col gap-1.5">
          <h3 className="text-sm font-semibold text-fg-muted">{t("rb.rule.inShort")}</h3>
          <p className="leading-relaxed text-fg" dir="auto">
            {summary}
          </p>
        </section>
      )}

      <OfficialReference rule={rule} />

      <details className="group rounded-lg border border-border bg-surface" data-testid="rule-more">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 font-medium text-fg outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus">
          {t("rb.rule.more")}
          <ChevronDown
            aria-hidden="true"
            className="size-4 shrink-0 text-fg-muted transition-transform group-open:rotate-180"
          />
        </summary>
        <dl className="flex flex-col gap-3 border-t border-border px-4 py-3.5">
          <MoreDetails rule={rule} />
          {context === "organization" && rule.packName && (
            <Row term={t("rb.detail.pack")}>
              <span dir="auto">{lang === "en" ? rule.packName.en : rule.packName.ar}</span>
              <span className="block text-xs text-fg-muted">{label.sector(rule.sector)}</span>
            </Row>
          )}
          <Row term={t("rb.detail.legalReview")}>
            {rule.legalReviewedAt
              ? t("rb.detail.legalReviewedOn", { d: formatDate(rule.legalReviewedAt) })
              : t("rb.detail.notLegallyReviewed")}
          </Row>
        </dl>
      </details>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </>
  );
}

function OfficialReference({ rule }: { rule: RuleView }) {
  const { t, formatDate } = useI18n();
  const label = useLabels();
  const check = rule.sourceCheck;
  // SALEEM's own checks cite no regulation: their stored link is the product site, never shown as an official source.
  const internal = rule.status === "system" || check?.state === "internal_system_check";
  const href = internal
    ? null
    : officialSourceHref({ source_verified_url: check?.verifiedUrl, source_url: rule.source?.url });
  const title = internal
    ? t("rb.srcv.internal_system_check")
    : check?.documentTitle ||
      label.sourceTitle(rule) ||
      (href ? t("rb.detail.officialSource") : t("rb.detail.noSource"));
  const meta = [
    rule.articleRef ? t("rb.rule.article", { a: rule.articleRef }) : null,
    check?.page ? t("rb.rule.page", { n: check.page }) : null,
  ].filter(Boolean) as string[];
  return (
    <section
      className="flex flex-col gap-2.5 rounded-lg border border-border bg-surface p-4"
      data-testid="rule-reference"
    >
      <h3 className="text-sm font-semibold text-fg-muted">{t("rb.rule.reference")}</h3>
      <p className="font-medium leading-snug text-fg" dir="auto">
        {title}
      </p>
      {meta.length > 0 && (
        // QA3-5: no dir="auto": every part sits in <bdi>, so "auto" found no strong character and fell back to LTR.
        <p className="text-sm text-fg">
          {meta.map((m, i) => (
            <span key={m}>
              {i > 0 && <span aria-hidden="true"> · </span>}
              <bdi>{m}</bdi>
            </span>
          ))}
        </p>
      )}
      <span className="flex flex-wrap items-center gap-2 text-xs text-fg-muted">
        <SourceCheckBadge
          state={check?.state ?? (rule.status === "system" ? "internal_system_check" : null)}
        />
        {check?.verifiedAt && (
          <span>{t("rb.rule.verifiedOn", { d: formatDate(check.verifiedAt) })}</span>
        )}
      </span>
      {(check?.version || check?.effectiveDate || rule.sourceDate) && (
        <p className="text-xs text-fg-muted" dir="auto">
          {check?.version && (
            <span className="block">{t("rb.rule.version", { v: check.version })}</span>
          )}
          {check?.effectiveDate && (
            <span className="block">
              {t("rb.rule.effective", { d: formatDate(check.effectiveDate) })}
            </span>
          )}
          {!check?.version && rule.sourceDate && (
            <span className="block">
              {t("rb.detail.sourceDate")} <bdi>{rule.sourceDate}</bdi>
            </span>
          )}
        </p>
      )}
      {rule.citationScope === "homepage" && !check?.verifiedUrl && (
        <p className="text-xs text-warning">{t("rb.detail.homepageOnly")}</p>
      )}
      {href && (
        <a
          href={href}
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex items-center gap-1.5 self-start text-sm font-medium text-green hover:underline"
        >
          {t("rb.rule.openSource")}
          <ExternalLink aria-hidden="true" className="size-3.5" />
          <span className="sr-only">{t("rb.detail.opensNewTab")}</span>
        </a>
      )}
      {check && check.state !== "internal_system_check" && (
        <p className="text-xs text-fg-muted">{t("rb.rule.notLegal")}</p>
      )}
    </section>
  );
}

function Row({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 border-t border-border pt-3 first:border-t-0 first:pt-0">
      <dt className="text-xs font-semibold text-fg-muted">{term}</dt>
      <dd className="text-sm leading-relaxed text-fg">{children}</dd>
    </div>
  );
}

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

function MoreDetails({ rule }: { rule: RuleView }) {
  const { t } = useI18n();
  const tt = t as (k: TKey, v?: Record<string, string | number>) => string;
  const app = applicabilityLines(rule.applicability, tt);
  const how = rule.checkMode
    ? t(`rb.checkMode.${rule.checkMode}` as TKey)
    : rule.checkKind
      ? t(`rb.checkKind.${rule.checkKind}` as TKey)
      : null;
  const na = <span className="text-fg-muted">{t("rb.detail.notAvailable")}</span>;
  return (
    <>
      {rule.officialTextAr && (
        <Row term={t("rb.detail.officialText")}>
          <ArabicText>{rule.officialTextAr}</ArabicText>
        </Row>
      )}
      <Row term={t("rb.detail.applicability")}>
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
      </Row>
      <Row term={t("rb.detail.howChecked")}>{how ?? na}</Row>
      {rule.evidencePolicyAr && (
        <Row term={t("rb.detail.evidence")}>
          <ArabicText>{rule.evidencePolicyAr}</ArabicText>
        </Row>
      )}
    </>
  );
}

function Related({ rule, all }: { rule: RuleView; all: RuleView[] }) {
  const { t } = useI18n();
  const label = useLabels();
  const related = useMemo(
    () =>
      all
        .filter(
          (r) =>
            r.authority === rule.authority &&
            r.code !== rule.code &&
            statusGroup(r.status) !== "archived",
        )
        .sort(
          (a, b) =>
            Number(statusGroup(a.status) !== "checked") -
            Number(statusGroup(b.status) !== "checked"),
        )
        .slice(0, 4),
    [all, rule],
  );
  if (!related.length) return null;
  return (
    <section className="flex flex-col gap-2" data-testid="rule-related">
      <h3 className="text-sm font-semibold text-fg-muted">
        {t("rb.rule.related", { authority: label.authority(rule.authority) })}
      </h3>
      <ul className="flex flex-col divide-y divide-border rounded-lg border border-border bg-surface">
        {related.map((r) => {
          const link = ruleLinkProps(r.code);
          return link ? (
            <li key={r.id}>
              <Link
                {...link}
                resetScroll={false}
                className="flex items-center gap-2 px-3.5 py-2.5 text-sm outline-none hover:bg-sunken/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
              >
                <span className="min-w-0 flex-1 truncate" dir="auto">
                  {label.title(r)}
                </span>
                <StatusBadge status={r.status} />
              </Link>
            </li>
          ) : null;
        })}
      </ul>
    </section>
  );
}

function DetailSkeleton() {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-3" aria-busy="true" aria-label={t("rb.rule.loading")}>
      <Skeleton className="h-6 w-1/3" />
      <Skeleton className="h-8 w-3/4" />
      <Skeleton className="h-24 w-full rounded-lg" />
      <Skeleton className="h-32 w-full rounded-lg" />
    </div>
  );
}

function NotFound() {
  const { t } = useI18n();
  return (
    <div
      className="flex flex-col items-start gap-3 rounded-lg border border-border bg-surface p-5"
      data-testid="rule-not-found"
    >
      <SearchX aria-hidden="true" className="size-6 text-fg-muted" />
      <h2 id="rule-detail-title" className="text-lg font-bold text-fg">
        {t("rb.rule.notFoundTitle")}
      </h2>
      <p className="text-sm text-fg-muted">{t("rb.rule.notFoundBody")}</p>
      <Button asChild variant="secondary" size="sm">
        <Link to="/rules">{t("rb.rule.back")}</Link>
      </Button>
    </div>
  );
}

function CompanyRuleNotice({ canOpen }: { canOpen: boolean }) {
  const { t } = useI18n();
  return (
    <div
      className="flex flex-col items-start gap-3 rounded-lg border border-border bg-surface p-5"
      data-testid="rule-company"
    >
      <Lock aria-hidden="true" className="size-6 text-fg-muted" />
      <h2 id="rule-detail-title" className="text-lg font-bold text-fg">
        {t("rb.rule.companyTitle")}
      </h2>
      <p className="text-sm text-fg-muted">{t("rb.rule.companyBody")}</p>
      {canOpen && (
        <Button asChild variant="secondary" size="sm">
          <Link to="/company-rules">{t("rb.rule.companyOpen")}</Link>
        </Button>
      )}
    </div>
  );
}
