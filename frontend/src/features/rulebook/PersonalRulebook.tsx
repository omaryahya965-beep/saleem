// B. Individual rulebook (signed-in personal workspace). One primary action (check an ad), one summary line, a light
// row of the rules creators ask about most (each opens its rule), then the explorer. The former «common requirements»
// cards and the coverage table are gone: their rules are one tap away, with their status and official reference.
import { Link } from "@tanstack/react-router";
import { ScanSearch } from "lucide-react";
import { useMemo } from "react";
import { Button, Page, PageHeader } from "@/components/ui";
import { useI18n } from "@/i18n";
import { ruleLinkProps } from "@/lib/rules/links";
import { cn } from "@/lib/utils";
import { CREATOR_PICKS } from "./categories";
import type { RuleView } from "./enrich";
import { RulebookSummary, StatusBadge, StatusLegend, useLabels } from "./parts";
import type { RulebookViewProps } from "./RulebookPage";

export function PersonalRulebook({ data, detailOpen, children }: RulebookViewProps) {
  const { t } = useI18n();
  const label = useLabels();
  const picks = useMemo(() => {
    const byCode = new Map(data.rules.map((r) => [r.code, r]));
    return CREATOR_PICKS.map((c) => byCode.get(c)).filter((r): r is RuleView => Boolean(r));
  }, [data.rules]);

  return (
    <Page className="flex flex-col gap-6">
      <div className={cn("flex flex-col gap-6", detailOpen && "hidden lg:flex")}>
        <PageHeader
          title={t("rb.title")}
          description={t("rb.lead.personal")}
          actions={
            <Button asChild icon={<ScanSearch />}>
              <Link to="/new">{t("rb.personal.checkCta")}</Link>
            </Button>
          }
        />
        {!data.isPending && !data.isError && <RulebookSummary totals={data.totals} />}
        {picks.length > 0 && (
          <section
            aria-labelledby="rb-picks"
            className="flex flex-col gap-2"
            data-testid="rb-picks"
          >
            <h2 id="rb-picks" className="text-sm font-semibold text-fg-muted">
              {t("rb.picks.title")}
            </h2>
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {picks.map((r) => {
                const link = ruleLinkProps(r.code);
                return link ? (
                  <li key={r.id}>
                    <Link
                      {...link}
                      resetScroll={false}
                      className="flex h-full flex-col gap-2 rounded-lg border border-green/20 bg-green-bg/40 p-3 text-sm outline-none hover:border-green/50 focus-visible:ring-2 focus-visible:ring-focus"
                    >
                      <span className="font-semibold leading-snug text-fg" dir="auto">
                        {label.title(r)}
                      </span>
                      <StatusBadge status={r.status} className="mt-auto self-start" />
                    </Link>
                  </li>
                ) : null;
              })}
            </ul>
          </section>
        )}
      </div>
      {children}
      <div className={cn("flex flex-col gap-3", detailOpen && "hidden lg:flex")}>
        <StatusLegend />
        <p className="text-xs text-fg-muted">{t("rb.notLegalAdvice")}</p>
      </div>
    </Page>
  );
}
