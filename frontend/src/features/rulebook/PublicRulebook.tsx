// A. Public rulebook (signed out, inside the public chrome): discovery. What SALEEM really applies per authority,
// then every rule by authority with its official reference and verification status. No management controls, no model
// instructions, no internal configuration.
import { Link } from "@tanstack/react-router";
import { ArrowLeft, Info } from "lucide-react";
import { Page } from "@/components/ui";
import { useI18n } from "@/i18n";
import { CoverageSummary, CoverageTable, RuleBrowser, RulebookStates, StatusLegend } from "./parts";
import type { RulebookViewProps } from "./RulebookPage";

export function PublicRulebook({ data, initialQuery, openRule }: RulebookViewProps) {
  const { t } = useI18n();
  return (
    <>
      <header className="border-b border-forest/10">
        <Page className="flex flex-col gap-3 pb-8 sm:pb-10">
          <p className="inline-flex items-center gap-2 text-sm font-medium text-gold-deep">
            <span aria-hidden="true" className="h-px w-6 bg-gold-deep" />
            {t("rb.public.eyebrow")}
          </p>
          <h1 className="font-display text-[30px] leading-[1.3] font-bold text-balance text-forest sm:text-[40px] ltr:font-sans ltr:tracking-tight">
            {t("rb.title")}
          </h1>
          <p className="max-w-3xl text-base text-muted sm:text-lg">{t("rb.public.lead")}</p>
          {data.version && (
            <p className="text-xs text-muted">
              {t("rb.version", { v: `\u2066${data.version.version_label}\u2069` })}
            </p>
          )}
        </Page>
      </header>
      <Page className="flex flex-col gap-10">
        <RulebookStates data={data}>
          <section aria-labelledby="rb-coverage-title" className="flex flex-col gap-3">
            <h2 id="rb-coverage-title" className="text-xl font-bold text-forest sm:text-2xl">
              {t("rb.public.coverageTitle")}
            </h2>
            <CoverageSummary totals={data.totals} />
            <CoverageTable rows={data.coverage} caption={t("rb.public.coverageTitle")} />
            <StatusLegend />
          </section>

          <RuleBrowser
            rules={data.rules}
            initialQuery={initialQuery}
            onOpen={openRule}
            heading={
              <div className="flex flex-col gap-1">
                <h2 id="rb-browser-title" className="text-xl font-bold text-forest sm:text-2xl">
                  {t("rb.public.browseTitle")}
                </h2>
                <p className="text-sm text-muted">{t("rb.public.browseLead")}</p>
              </div>
            }
          />
        </RulebookStates>

        <aside className="flex flex-col gap-4 rounded-lg border border-forest/10 bg-surface p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div className="flex items-start gap-3">
            <Info aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-gold-deep" />
            <div className="flex flex-col gap-1">
              <p className="font-bold text-forest">{t("rb.notice.title")}</p>
              <p className="text-sm text-muted">{t("rb.notice.body")}</p>
            </div>
          </div>
          <Link
            to="/sample"
            className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-forest px-5 text-sm font-medium text-cream hover:bg-forest/90 focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none"
          >
            {t("rb.public.sampleCta")}
            <ArrowLeft aria-hidden="true" className="size-4 ltr:rotate-180" />
          </Link>
        </aside>
      </Page>
    </>
  );
}
