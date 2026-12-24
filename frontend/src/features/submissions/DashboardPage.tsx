import { Page, Skeleton, type StatusTone } from "@/components/ui";
import type { TKey } from "@/i18n";
import { analysisNeverStarted } from "@/features/reports/model";
import { useOrgPicker } from "@/features/libraries/orgPicker";
import { PersonalDashboard } from "@/features/personal/PersonalDashboard";
import { OrgHome } from "@/features/org/OrgHome";

/** Status chip of a legacy check (archive and organisation check lists). */
export function statusOf(s: {
  status: string;
  overall_status: string | null;
  attempts: number;
  heartbeat_at: string | null;
  created_at: string;
}): {
  tone: StatusTone;
  key: TKey;
} {
  if (s.status === "failed") return { tone: "neutral", key: "status.failed" };
  if (analysisNeverStarted(s, Date.now(), false))
    return { tone: "neutral", key: "status.not_checked" };
  if (s.status !== "done") return { tone: "processing", key: "status.processing" };
  if (s.overall_status === "needs_fixes") return { tone: "violation", key: "status.needs_fixes" };
  if (s.overall_status === "review") return { tone: "warning", key: "status.review" };
  return { tone: "ready", key: "status.ready" };
}

/**
 * «الرئيسية». The personal workspace has its own home (check an ad before publishing); an organisation opens the
 * role's home (FE redesign: one primary action, one «needs your attention» list, one role section).
 */
export function DashboardPage() {
  const picker = useOrgPicker();
  if (picker.mode === "personal" && picker.personal.data)
    return <PersonalDashboard workspace={picker.personal.data} />;
  if (picker.orgs.isPending || picker.mine.isPending || picker.personal.isPending || !picker.role)
    return (
      <Page className="flex flex-col gap-6">
        <Skeleton className="h-24" />
        <Skeleton className="h-72" />
      </Page>
    );
  return <OrgHome />;
}
