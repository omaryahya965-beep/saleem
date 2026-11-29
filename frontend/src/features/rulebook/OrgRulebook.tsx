// C. Organisation rulebook (the ACTIVE organisation workspace): coverage for the organisation's sector first, its
// company rules entry (by permission), then every rule with its status. Rule packs are read-only information in a
// secondary area: since D217 every analysis considers every pack, so there is nothing to switch on or off here.
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChevronDown, ScanSearch, ScrollText } from "lucide-react";
import { Badge, Button, Card, Page, PageHeader, Skeleton } from "@/components/ui";
import { canSeePage } from "@/components/layout/navModel";
import { useI18n, type TKey } from "@/i18n";
import { useAuth } from "@/lib/api/auth";
import { useOrgSettings } from "@/lib/api/promotions";
import { useIsAdmin } from "@/lib/api/roles";
import { can } from "@/lib/permissions";
import { supabase } from "@/lib/supabase";
import { useOrgPicker } from "@/features/libraries/orgPicker";
import { PackOverview } from "./RulePacks";
import { CoverageSummary, CoverageTable, RuleBrowser, RulebookStates, StatusLegend } from "./parts";
import type { RulebookViewProps } from "./RulebookPage";

const rpc = supabase.rpc.bind(supabase) as unknown as (
  fn: string,
  args?: Record<string, unknown>,
) => PromiseLike<{ data: unknown; error: { message: string } | null }>;

/** The authorities the server recommends for a sector (same function the advertisement form uses). */
function useSectorAuthorities(sector: string | null) {
  return useQuery({
    queryKey: ["rb-sector-authorities", sector],
    enabled: Boolean(sector),
    staleTime: 30 * 60_000,
    queryFn: async () => {
      const { data, error } = await rpc("recommend_authorities", {
        _sector: sector,
        _category: null,
        _communication_type: null,
        _channels: null,
        _is_paid: false,
        _ai_used: false,
      });
      if (error) throw error;
      return (data as string[] | null) ?? [];
    },
  });
}

const NONE: string[] = [];

export function OrgRulebook({ data, initialQuery, openRule }: RulebookViewProps) {
  const { t } = useI18n();
  const { user } = useAuth();
  const picker = useOrgPicker();
  const platformAdmin = useIsAdmin(user?.id).data === true;
  const settings = useOrgSettings(picker.orgId || null);
  const org = (picker.orgs.data ?? []).find((o) => o.id === picker.orgId);
  const sector = settings.data?.sector ?? null;
  const sectorAuthorities = useSectorAuthorities(sector);
  const features = (settings.data?.features ?? {}) as Record<string, unknown>;
  const flags = Object.fromEntries(Object.entries(features).map(([k, v]) => [k, v === true]));
  const access = { role: picker.role, flags, platformAdmin };
  const seeCompanyRules = canSeePage("companyRules", access);
  const canEnableCompanyRules =
    !flags["internal_rules"] &&
    can(picker.role, "manage_settings") &&
    canSeePage("features", access);
  const canCheck = canSeePage("new", access);
  const canEditSector = can(picker.role, "manage_settings");
  const mine = sectorAuthorities.data ?? NONE;

  return (
    <Page className="flex flex-col gap-8">
      <PageHeader
        title={t("rb.title")}
        eyebrow={org ? <Badge variant="outline">{org.name}</Badge> : undefined}
        description={t("rb.org.lead")}
        actions={
          canCheck ? (
            <Button asChild icon={<ScanSearch />}>
              <Link to="/new">{t("rb.org.checkCta")}</Link>
            </Button>
          ) : undefined
        }
      />

      <RulebookStates data={data}>
        <section aria-labelledby="rb-coverage-title" className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <h2 id="rb-coverage-title" className="text-xl font-bold text-fg">
              {t("rb.org.coverageTitle")}
            </h2>
            {settings.isPending ? (
              <Skeleton className="h-5 w-64" />
            ) : sector ? (
              <p className="text-sm text-fg-muted">
                {t("rb.org.sectorLine", { sector: t(`rb.orgSector.${sector}` as TKey) })}
              </p>
            ) : (
              <p className="text-sm text-fg-muted">
                {t("rb.org.noSector")}{" "}
                {canEditSector && picker.orgId && (
                  <Link
                    to="/org/$id"
                    params={{ id: picker.orgId }}
                    className="font-medium text-green hover:underline"
                  >
                    {t("rb.org.setSector")}
                  </Link>
                )}
              </p>
            )}
          </div>
          <CoverageSummary totals={data.totals} />
          <CoverageTable
            rows={data.coverage}
            highlight={mine}
            highlightLabel={t("rb.org.yourSector")}
            caption={t("rb.org.coverageTitle")}
          />
          <p className="text-xs text-fg-muted">{t("rb.org.allConsidered")}</p>
          <StatusLegend />
        </section>

        {(seeCompanyRules || canEnableCompanyRules) && (
          <Card
            className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
            data-testid="rb-company-rules"
          >
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-green-bg text-green [&_svg]:size-5">
                <ScrollText aria-hidden="true" />
              </span>
              <div className="flex flex-col gap-1">
                <h2 className="font-bold text-fg">{t("rb.org.companyTitle")}</h2>
                <p className="text-sm text-fg-muted">
                  {seeCompanyRules ? t("rb.org.companyBody") : t("rb.org.companyOff")}
                </p>
              </div>
            </div>
            <Button asChild variant="secondary" className="shrink-0 self-start sm:self-auto">
              {seeCompanyRules ? (
                <Link to="/company-rules">{t("rb.org.companyOpen")}</Link>
              ) : (
                <Link to="/features">{t("rb.org.companyEnable")}</Link>
              )}
            </Button>
          </Card>
        )}

        <RuleBrowser
          rules={data.rules}
          initialQuery={initialQuery}
          onOpen={openRule}
          priority={mine}
          heading={
            <h2 id="rb-browser-title" className="text-xl font-bold text-fg">
              {t("rb.org.browseTitle")}
            </h2>
          }
        />

        <details
          className="group rounded-lg border border-border bg-surface"
          data-testid="rb-advanced"
        >
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus sm:px-5">
            <span className="flex flex-col">
              <span className="font-bold text-fg">{t("rb.packs.title")}</span>
              <span className="text-xs text-fg-muted">{t("rb.packs.summary")}</span>
            </span>
            <ChevronDown
              aria-hidden="true"
              className="size-5 shrink-0 text-fg-muted transition-transform group-open:rotate-180"
            />
          </summary>
          <div className="border-t border-border p-3 sm:p-4">
            <PackOverview packs={data.packs} rules={data.rules} />
          </div>
        </details>
      </RulebookStates>
    </Page>
  );
}
