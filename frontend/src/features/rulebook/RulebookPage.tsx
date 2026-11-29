// /rules: one route, three rulebooks chosen by where the visitor is (spec §10). Signed out → the public rulebook inside
// the public chrome; a signed-in personal workspace → the individual rulebook; an organisation workspace (the ACTIVE
// one) → the organisation rulebook. All three share useRulebookData and the C3 status; only presentation and actions
// differ. Each context works on direct URL access (`?q=` searches, `?rule=CODE` opens a rule).
import { useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { useState } from "react";
import { Button, Page, Skeleton } from "@/components/ui";
import { useI18n } from "@/i18n";
import { useAuth } from "@/lib/api/auth";
import { useIsAdmin } from "@/lib/api/roles";
import { useOrgPicker } from "@/features/libraries/orgPicker";
import { OrgRulebook } from "./OrgRulebook";
import { PersonalRulebook } from "./PersonalRulebook";
import { PublicRulebook } from "./PublicRulebook";
import { ReviewStateDialog } from "./RulePacks";
import { RuleDetailDialog, type RulebookContext } from "./parts";
import { useRulebookData, type RulebookData } from "./useRulebookData";
import type { RuleView } from "./enrich";

export interface RulebookViewProps {
  data: RulebookData;
  initialQuery: string;
  openRule: (r: RuleView) => void;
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
  const search = useSearch({ strict: false }) as { q?: string; rule?: string };
  const navigate = useNavigate();
  const platformAdmin = useIsAdmin(user?.id).data === true;
  const [reviewing, setReviewing] = useState<string | null>(null);

  const params = useParams({ strict: false }) as { code?: string };
  const openCode = params.code ?? search.rule;
  const selected = openCode ? (data.rules.find((r) => r.code === openCode) ?? null) : null;
  const setRule = (code: string | undefined) =>
    void (code
      ? navigate({ to: "/rules/$code", params: { code }, search: { q: search.q }, resetScroll: false })
      : navigate({ to: "/rules", search: { q: search.q }, resetScroll: false }));
  const props: RulebookViewProps = {
    data,
    initialQuery: search.q ?? "",
    openRule: (r) => setRule(r.code),
  };

  if (!context)
    return (
      <Page className="flex min-h-[100dvh] flex-col gap-4">
        <Skeleton className="h-10 w-1/2" />
        <Skeleton className="h-24 w-full rounded-lg" />
        <Skeleton className="h-64 w-full rounded-lg" />
      </Page>
    );

  const reviewRow = reviewing ? data.rows.find((r) => r.id === reviewing) : undefined;
  return (
    <>
      {context === "public" ? (
        <PublicRulebook {...props} />
      ) : context === "personal" ? (
        <PersonalRulebook {...props} />
      ) : (
        <OrgRulebook {...props} />
      )}
      <RuleDetailDialog
        rule={selected}
        context={context}
        onClose={() => setRule(undefined)}
        actions={
          platformAdmin && context !== "public" && selected ? (
            <Button variant="secondary" onClick={() => setReviewing(selected.id)}>
              {t("rb.admin.changeState")}
            </Button>
          ) : undefined
        }
      />
      {reviewRow && <ReviewStateDialog rule={reviewRow} onClose={() => setReviewing(null)} />}
    </>
  );
}
