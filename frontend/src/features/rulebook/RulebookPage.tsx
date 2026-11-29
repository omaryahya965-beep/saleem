// /rules and /rules/$code: one page, three rulebooks chosen by where the visitor is (spec §10). Signed out → the public
// rulebook inside the public chrome; a personal workspace → the individual rulebook; the ACTIVE organisation → the
// organisation rulebook. All three share useRulebookData, the C3 status, the explorer and the rule view; only the
// header, the light introduction and the actions differ. A rule opens at its stable URL (lib/rules/links.ts): beside
// the list on wide screens, as its own screen on phones. The old `?rule=CODE` form redirects to /rules/CODE.
import { useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button, Page, Skeleton } from "@/components/ui";
import { useI18n } from "@/i18n";
import { useAuth } from "@/lib/api/auth";
import { useIsAdmin } from "@/lib/api/roles";
import { normalizeRuleCode } from "@/lib/rules/links";
import { cn } from "@/lib/utils";
import { useOrgPicker } from "@/features/libraries/orgPicker";
import { filterRules, type ExplorerFilter } from "./categories";
import { RuleExplorer } from "./explorer";
import { OrgRulebook } from "./OrgRulebook";
import { useOrgRulebookContext } from "./orgContext";
import { PersonalRulebook } from "./PersonalRulebook";
import { PublicRulebook } from "./PublicRulebook";
import { RuleDetail } from "./RuleDetail";
import { ReviewStateDialog } from "./RulePacks";
import { RulebookStates, useLabels, type RulebookContext } from "./parts";
import { useRulebookData, type RulebookData } from "./useRulebookData";

export interface RulebookViewProps {
  data: RulebookData;
  /** a rule is open: on phones the introduction steps aside for it */
  detailOpen: boolean;
  /** the explorer and the rule view */
  children: ReactNode;
}

function useContextKind(): RulebookContext | null {
  const { user, ready } = useAuth();
  const picker = useOrgPicker();
  if (!ready) return null;
  if (!user) return "public";
  if (picker.orgs.isPending || picker.mine.isPending || picker.personal.isPending) return null;
  return picker.mode === "organization" ? "organization" : "personal";
}

export function RulebookPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const context = useContextKind();
  const data = useRulebookData();
  const label = useLabels();
  const search = useSearch({ strict: false }) as {
    q?: string;
    cat?: string;
    auth?: string;
    rule?: string;
    v?: string;
  };
  const params = useParams({ strict: false }) as { code?: string };
  const navigate = useNavigate();
  const platformAdmin = useIsAdmin(user?.id).data === true;
  const org = useOrgRulebookContext(context === "organization");
  const [reviewing, setReviewing] = useState<string | null>(null);
  const [filter, setFilter] = useState<ExplorerFilter>(() => ({
    q: search.q ?? "",
    cat: search.cat ?? "all",
    auth: search.auth ?? "all",
    status: "all",
  }));

  // Legacy `?rule=CODE` → the stable /rules/CODE.
  const legacy = !params.code ? normalizeRuleCode(search.rule) : null;
  useEffect(() => {
    if (legacy)
      void navigate({
        to: "/rules/$code",
        params: { code: legacy },
        search: { v: search.v },
        replace: true,
      });
  }, [legacy, navigate, search.v]);

  const code = params.code ?? null;
  const selected = code ? (data.rules.find((r) => r.code === code) ?? null) : null;
  const list = useMemo(
    () =>
      filterRules(data.rules, filter, {
        sectorAuthorities: org.sectorAuthorities,
        labels: (r) => [label.authority(r.authority), label.sector(r.sector)],
      }),
    [data.rules, filter, org.sectorAuthorities, label],
  );

  // Phones: opening a rule shows it from the top; closing returns to where the list was.
  const listScroll = useRef(0);
  useEffect(() => {
    if (typeof window === "undefined" || window.matchMedia("(min-width: 1024px)").matches) return;
    if (code) window.scrollTo({ top: 0 });
    else window.scrollTo({ top: listScroll.current });
  }, [code]);
  const close = () => void navigate({ to: "/rules", search: {}, resetScroll: false });
  useEffect(() => {
    const onScroll = () => {
      if (!code) listScroll.current = window.scrollY;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [code]);

  if (!context)
    return (
      <Page className="flex min-h-[100dvh] flex-col gap-4">
        <Skeleton className="h-10 w-1/2" />
        <Skeleton className="h-12 w-full rounded-full" />
        <Skeleton className="h-64 w-full rounded-lg" />
      </Page>
    );

  const open = Boolean(code);
  const body = (
    <RulebookStates data={data}>
      <div
        className={cn(
          open && "lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,460px)] lg:items-start lg:gap-8",
        )}
      >
        <div className={cn(open && "hidden lg:block")}>
          <RuleExplorer
            rules={data.rules}
            list={list}
            filter={filter}
            onFilter={setFilter}
            selectedCode={code}
            sectorAuthorities={context === "organization" ? org.sectorAuthorities : undefined}
            compact={open}
          />
        </div>
        {code && (
          <aside
            className="lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto lg:rounded-xl lg:border lg:border-border lg:bg-paper lg:p-5"
            aria-label={t("rb.rule.reference")}
          >
            <RuleDetail
              code={code}
              rule={selected}
              version={search.v}
              activeVersionId={data.version?.id ?? null}
              context={context}
              list={list}
              all={data.rules}
              packs={data.packs}
              sources={data.sources}
              canOpenCompanyRules={org.seeCompanyRules}
              onClose={close}
              actions={
                platformAdmin && context !== "public" && selected ? (
                  <Button variant="secondary" size="sm" onClick={() => setReviewing(selected.id)}>
                    {t("rb.admin.changeState")}
                  </Button>
                ) : undefined
              }
            />
          </aside>
        )}
      </div>
    </RulebookStates>
  );

  const reviewRow = reviewing ? data.rows.find((r) => r.id === reviewing) : undefined;
  const props: RulebookViewProps = { data, detailOpen: open, children: body };
  return (
    <>
      {context === "public" ? (
        <PublicRulebook {...props} />
      ) : context === "personal" ? (
        <PersonalRulebook {...props} />
      ) : (
        <OrgRulebook {...props} org={org} filter={filter} onFilter={setFilter} />
      )}
      {reviewRow && <ReviewStateDialog rule={reviewRow} onClose={() => setReviewing(null)} />}
    </>
  );
}
