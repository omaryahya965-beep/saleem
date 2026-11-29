// A. Public rulebook (signed out, inside the public chrome): a short editorial header, one honest summary line, then
// the explorer. The «not a regulator» note stays, small, under the list. No management, no internal configuration.
import { Link } from "@tanstack/react-router";
import { ArrowLeft, Info } from "lucide-react";
import { Page } from "@/components/ui";
import { useI18n } from "@/i18n";
import { cn } from "@/lib/utils";
import { RulebookSummary, StatusLegend } from "./parts";
import type { RulebookViewProps } from "./RulebookPage";

export function PublicRulebook({ data, detailOpen, children }: RulebookViewProps) {
  const { t } = useI18n();
  return (
    <>
      <header className={cn("border-b border-forest/10", detailOpen && "hidden lg:block")}>
        <Page className="flex flex-col gap-3 pb-6 sm:pb-8">
          <p className="inline-flex items-center gap-2 text-sm font-medium text-gold-deep">
            <span aria-hidden="true" className="h-px w-6 bg-gold-deep" />
            {t("rb.public.eyebrow")}
          </p>
          <h1 className="font-display text-[30px] leading-[1.3] font-bold text-balance text-forest sm:text-[40px] ltr:font-sans ltr:tracking-tight">
            {t("rb.title")}
          </h1>
          <p className="max-w-2xl text-base text-muted sm:text-lg">{t("rb.lead.public")}</p>
          {!data.isPending && !data.isError && (
            <RulebookSummary totals={data.totals} className="text-sm text-muted" />
          )}
        </Page>
      </header>
      <Page className="flex flex-col gap-8">
        {children}
        <div className={cn("flex flex-col gap-4", detailOpen && "hidden lg:flex")}>
          <StatusLegend />
          <aside className="flex flex-col gap-3 rounded-lg border border-forest/10 bg-surface p-4 text-sm sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <p className="flex items-start gap-2.5 text-muted">
              <Info aria-hidden="true" className="mt-0.5 size-4.5 shrink-0 text-gold-deep" />
              <span>
                <span className="font-semibold text-forest">{t("rb.notice.title")}.</span>{" "}
                {t("rb.notice.body")}
              </span>
            </p>
            <Link
              to="/sample"
              className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-full border border-forest/20 px-4 font-medium text-forest hover:bg-forest/5 focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none"
            >
              {t("rb.public.sampleCta")}
              <ArrowLeft aria-hidden="true" className="size-4 ltr:rotate-180" />
            </Link>
          </aside>
        </div>
      </Page>
    </>
  );
}
