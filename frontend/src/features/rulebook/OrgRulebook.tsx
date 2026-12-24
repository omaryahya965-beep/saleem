// C. Organisation rulebook (the ACTIVE organisation workspace). Header with the organisation and its one action, a light
// strip with the sector (its authorities open the sector filter) and the company-rules entry with its status, then
// the explorer. Rule packs are read-only background, collapsed at the bottom: since D217 every analysis considers
// every pack, so there is nothing to switch on here.
import { Link } from "@tanstack/react-router";
import { ChevronDown, Landmark, ScanSearch, ScrollText } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Page, PageHeader, Skeleton } from "@/components/ui";
import { useI18n, type TKey } from "@/i18n";
import { cn } from "@/lib/utils";
import type { ExplorerFilter } from "./categories";
import type { OrgRulebookContext } from "./orgContext";
import { PackOverview } from "./RulePacks";
import { RulebookSummary, StatusLegend, useLabels } from "./parts";
import type { RulebookViewProps } from "./RulebookPage";

export function OrgRulebook({
  data,
  detailOpen,
  children,
  org,
  filter,
  onFilter,
}: RulebookViewProps & {
  org: OrgRulebookContext;
  filter: ExplorerFilter;
  onFilter: (f: ExplorerFilter) => void;
}) {
  const { t } = useI18n();
  const label = useLabels();
  const [packsOpened, setPacksOpened] = useState(false);
  const sectorName = org.sector ? t(`rb.orgSector.${org.sector}` as TKey) : null;

  return (
    <Page className="flex flex-col gap-6">
      <div className={cn("flex flex-col gap-5", detailOpen && "hidden lg:flex")}>
        <PageHeader
          title={t("rb.title")}
          eyebrow={org.org ? <Badge variant="outline">{org.org.name}</Badge> : undefined}
          description={t("rb.lead.organization")}
          actions={
            org.canCheck ? (
              <Button asChild icon={<ScanSearch />}>
                <Link to="/new">{t("rb.org.checkCta")}</Link>
              </Button>
            ) : undefined
          }
        />
        {!data.isPending && !data.isError && <RulebookSummary totals={data.totals} />}

        <div
          className="grid gap-3 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]"
          data-testid="rb-org-strip"
        >
          <section
            className="flex flex-col gap-2.5 rounded-lg border border-border bg-surface p-4"
            aria-labelledby="rb-org-sector"
          >
            <h2 id="rb-org-sector" className="font-semibold text-fg">
              {org.sectorPending ? (
                <Skeleton className="h-5 w-40" />
              ) : sectorName ? (
                t("rb.orgx.sector", { sector: sectorName })
              ) : (
                t("rb.org.noSector")
              )}
            </h2>
            {sectorName && org.sectorAuthorities.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <p className="text-xs text-fg-muted">{t("rb.orgx.authorities")}</p>
                <ul className="flex flex-wrap gap-1.5">
                  {org.sectorAuthorities.map((a) => {
                    const on = filter.auth === a;
                    return (
                      <li key={a}>
                        <button
                          type="button"
                          aria-pressed={on}
                          onClick={() => onFilter({ ...filter, cat: "all", auth: on ? "all" : a })}
                          className={cn(
                            "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-focus",
                            on
                              ? "border-green bg-green text-white"
                              : "border-border bg-paper text-fg hover:border-green/40",
                          )}
                        >
                          <Landmark aria-hidden="true" className="size-3.5" />
                          {label.authority(a)}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            {!org.sectorPending && !sectorName && org.canEditSector && org.orgId && (
              <Link
                to="/org/$id"
                params={{ id: org.orgId }}
                className="self-start text-sm font-medium text-green hover:underline"
              >
                {t("rb.org.setSector")}
              </Link>
            )}
          </section>

          {(org.seeCompanyRules || org.canEnableCompanyRules) && (
            <section
              className="flex flex-col gap-2.5 rounded-lg border border-border bg-surface p-4"
              data-testid="rb-company-rules"
              aria-labelledby="rb-company-title"
            >
              <div className="flex items-center gap-2">
                <ScrollText aria-hidden="true" className="size-4.5 text-green" />
                <h2 id="rb-company-title" className="font-semibold text-fg">
                  {t("rb.org.companyTitle")}
                </h2>
                <Badge variant={org.companyRulesOn ? "green" : "outline"} className="ms-auto">
                  {org.companyRulesOn ? t("rb.orgx.companyOn") : t("rb.orgx.companyOffBadge")}
                </Badge>
              </div>
              <p className="text-sm text-fg-muted">
                {org.seeCompanyRules ? t("rb.org.companyBody") : t("rb.org.companyOff")}
              </p>
              <Button asChild size="sm" variant="secondary" className="self-start">
                {org.seeCompanyRules ? (
                  <Link to="/company-rules">{t("rb.org.companyOpen")}</Link>
                ) : (
                  <Link to="/features">{t("rb.org.companyEnable")}</Link>
                )}
              </Button>
            </section>
          )}
        </div>
      </div>

      {children}

      <div className={cn("flex flex-col gap-3", detailOpen && "hidden lg:flex")}>
        <StatusLegend />
        <details
          className="group rounded-lg border border-border bg-surface"
          data-testid="rb-advanced"
          onToggle={(e) => e.currentTarget.open && setPacksOpened(true)}
        >
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus">
            <span className="flex flex-col">
              <span className="font-medium text-fg">{t("rb.packs.title")}</span>
              <span className="text-xs text-fg-muted">{t("rb.packs.summary")}</span>
            </span>
            <ChevronDown
              aria-hidden="true"
              className="size-4 shrink-0 text-fg-muted transition-transform group-open:rotate-180"
            />
          </summary>
          <div className="border-t border-border p-3 sm:p-4">
            {packsOpened && <PackOverview packs={data.packs} rules={data.rules} />}
          </div>
        </details>
        <p className="text-xs text-fg-muted">{t("rb.notLegalAdvice")}</p>
      </div>
    </Page>
  );
}
