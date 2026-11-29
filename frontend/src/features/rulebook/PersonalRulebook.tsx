// B. Individual rulebook (signed-in personal workspace): practical creator compliance. The common requirements come
// first, each with its database rules and status; examples are SALEEM's illustrative wording, marked as such, never
// regulation text. Then the limitations, a link to check an ad, and every rule. No organisation rule management.
import { Link } from "@tanstack/react-router";
import {
  BadgeCheck,
  ChevronDown,
  Info,
  Megaphone,
  ScanSearch,
  Sparkles,
  TriangleAlert,
  Users,
} from "lucide-react";
import { useMemo, type ReactNode } from "react";
import { Badge, Button, Page, PageHeader } from "@/components/ui";
import { useI18n, type TKey } from "@/i18n";
import type { RuleView } from "./enrich";
import {
  CoverageSummary,
  CoverageTable,
  RuleBrowser,
  RulebookStates,
  StatusBadge,
  StatusLegend,
  useLabels,
} from "./parts";
import type { RulebookViewProps } from "./RulebookPage";

/** Creator topics → the database rules behind them. A topic without any of its rules in the database is not shown. */
const TOPICS: { id: string; icon: ReactNode; codes: string[]; example: boolean }[] = [
  { id: "disclosure", icon: <Megaphone />, codes: ["MAW-01"], example: true },
  { id: "mawthooq", icon: <BadgeCheck />, codes: ["MAW-04", "MAW-03", "MAW-02"], example: false },
  { id: "ai", icon: <Sparkles />, codes: ["AI-01"], example: true },
  { id: "claims", icon: <TriangleAlert />, codes: ["COM-01"], example: true },
  {
    id: "conduct",
    icon: <Users />,
    codes: ["CNT-01", "CNT-02", "CNT-03", "CNT-04", "CNT-05", "CNT-06"],
    example: false,
  },
];

function TopicCard({
  id,
  icon,
  rules,
  example,
  onOpen,
}: {
  id: string;
  icon: ReactNode;
  rules: RuleView[];
  example: boolean;
  onOpen: (r: RuleView) => void;
}) {
  const { t } = useI18n();
  const label = useLabels();
  return (
    <article
      className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4 sm:p-5"
      data-testid={`topic-${id}`}
    >
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-green-bg text-green [&_svg]:size-5">
          {icon}
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="font-bold text-fg">{t(`rb.topic.${id}.title` as TKey)}</h3>
          <p className="text-sm text-fg-muted">{t(`rb.topic.${id}.body` as TKey)}</p>
        </div>
      </div>
      {example && (
        <div className="rounded-md border border-dashed border-border-strong/60 bg-sunken/40 px-3 py-2.5 text-sm">
          <p className="text-xs font-semibold text-fg-muted">{t("rb.personal.exampleLabel")}</p>
          <p className="mt-1 text-fg">{t(`rb.topic.${id}.example` as TKey)}</p>
        </div>
      )}
      <ul className="mt-auto flex flex-col divide-y divide-border border-t border-border">
        {rules.map((r) => (
          <li key={r.id}>
            <button
              type="button"
              onClick={() => onOpen(r)}
              className="flex w-full flex-wrap items-center gap-x-2 gap-y-1 py-2.5 text-start text-sm outline-none hover:text-green focus-visible:ring-2 focus-visible:ring-focus"
            >
              <Badge mono>{r.code}</Badge>
              <span className="min-w-0 flex-1 basis-40" dir="auto">
                {label.title(r)}
              </span>
              <StatusBadge status={r.status} />
            </button>
          </li>
        ))}
      </ul>
    </article>
  );
}

export function PersonalRulebook({ data, initialQuery, openRule }: RulebookViewProps) {
  const { t } = useI18n();
  const topics = useMemo(() => {
    const byCode = new Map(data.rules.map((r) => [r.code, r]));
    return TOPICS.map((tp) => ({
      ...tp,
      rules: tp.codes.map((c) => byCode.get(c)).filter((r): r is RuleView => Boolean(r)),
    })).filter((tp) => tp.rules.length > 0);
  }, [data.rules]);

  return (
    <Page className="flex flex-col gap-8">
      <PageHeader
        title={t("rb.title")}
        description={t("rb.personal.lead")}
        actions={
          <Button asChild icon={<ScanSearch />}>
            <Link to="/new">{t("rb.personal.checkCta")}</Link>
          </Button>
        }
      />

      <RulebookStates data={data}>
        {topics.length > 0 && (
          <section aria-labelledby="rb-topics-title" className="flex flex-col gap-3">
            <div className="flex flex-col gap-1">
              <h2 id="rb-topics-title" className="text-xl font-bold text-fg">
                {t("rb.personal.topicsTitle")}
              </h2>
              <p className="text-sm text-fg-muted">{t("rb.personal.topicsLead")}</p>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {topics.map((tp) => (
                <TopicCard
                  key={tp.id}
                  id={tp.id}
                  icon={tp.icon}
                  rules={tp.rules}
                  example={tp.example}
                  onOpen={openRule}
                />
              ))}
            </div>
          </section>
        )}

        <aside
          className="flex items-start gap-3 rounded-lg border border-amber/25 bg-amber-bg p-4 text-sm"
          data-testid="rb-limitations"
        >
          <Info aria-hidden="true" className="mt-0.5 size-4.5 shrink-0 text-amber-text" />
          <div className="flex flex-col gap-1">
            <p className="font-semibold text-fg">{t("rb.personal.limitsTitle")}</p>
            <p className="text-fg-muted">{t("rb.personal.limitsBody")}</p>
          </div>
        </aside>

        <section aria-labelledby="rb-coverage-title" className="flex flex-col gap-3">
          <h2 id="rb-coverage-title" className="text-xl font-bold text-fg">
            {t("rb.personal.coverageTitle")}
          </h2>
          <CoverageSummary totals={data.totals} />
          <details className="group">
            <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 text-sm font-medium text-green outline-none focus-visible:ring-2 focus-visible:ring-focus">
              {t("rb.coverage.byAuthority")}
              <ChevronDown
                aria-hidden="true"
                className="size-4 transition-transform group-open:rotate-180"
              />
            </summary>
            <div className="mt-3 flex flex-col gap-3">
              <CoverageTable rows={data.coverage} caption={t("rb.coverage.byAuthority")} />
              <StatusLegend />
            </div>
          </details>
        </section>

        <RuleBrowser
          rules={data.rules}
          initialQuery={initialQuery}
          onOpen={openRule}
          heading={
            <h2 id="rb-browser-title" className="text-xl font-bold text-fg">
              {t("rb.personal.browseTitle")}
            </h2>
          }
        />
      </RulebookStates>
    </Page>
  );
}
