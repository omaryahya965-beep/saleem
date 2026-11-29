// Shared rulebook presentation: labels, the status badge, the status legend and the loading/error/empty states.
// The explorer (explorer.tsx) and the rule view (RuleDetail.tsx) compose these; none of them decides a rule's status
// (lib/rules/status.ts does).
import { ChevronDown, RotateCcw, SearchX } from "lucide-react";
import { useMemo, type ReactNode } from "react";
import { ApiErrorState } from "@/components/feedback/ApiErrorState";
import { Badge, Button, EmptyState, Skeleton } from "@/components/ui";
import { useI18n, type TKey } from "@/i18n";
import {
  statusHintKey,
  statusLabelKey,
  statusTone,
  type EffectiveStatus,
} from "@/lib/rules/status";
import { sourceCheckTone } from "./categories";
import type { RuleView } from "./enrich";
import type { RulebookData } from "./useRulebookData";

/** Where the rulebook is shown: decides what is displayed and which actions exist, never the data. */
export type RulebookContext = "public" | "personal" | "organization";

export function useLabels() {
  const { t, lang } = useI18n();
  return useMemo(
    () => ({
      authority: (a: string) => {
        const k = `rb.authority.${a}` as TKey;
        const v = t(k);
        return v === k ? a : v;
      },
      sector: (s: string) => {
        const k = `rb.sector.${s}` as TKey;
        const v = t(k);
        return v === k ? s : v;
      },
      status: (s: EffectiveStatus) => t(statusLabelKey(s)),
      title: (r: RuleView) => (lang === "en" ? r.title.en : r.title.ar),
      /** The short explanation; null when it only repeats the title (several CSV rules do). */
      summary: (r: RuleView) => {
        const s = lang === "en" ? (r.summary.en ?? r.summary.ar) : r.summary.ar;
        const title = lang === "en" ? r.title.en : r.title.ar;
        return s && s.trim() !== title.trim() ? s : null;
      },
      sourceTitle: (r: RuleView) =>
        r.source
          ? lang === "en"
            ? (r.source.title.en ?? r.source.title.ar)
            : r.source.title.ar
          : "",
    }),
    [t, lang],
  );
}

export function StatusBadge({
  status,
  className,
}: {
  status: EffectiveStatus;
  className?: string;
}) {
  const { t } = useI18n();
  return (
    <Badge variant={statusTone(status)} className={className}>
      {t(statusLabelKey(status))}
    </Badge>
  );
}

/** Loading, error (with retry) and empty states shared by every rulebook; renders children when there are rules. */
export function RulebookStates({ data, children }: { data: RulebookData; children: ReactNode }) {
  const { t } = useI18n();
  if (data.isError)
    return (
      <ApiErrorState title={t("rb.state.errorTitle")} error={data.error} onRetry={data.refetch} />
    );
  if (data.isPending)
    return (
      // D242: the placeholder reserves the page height so the footer does not jump when the rules arrive (CLS).
      <div
        className="flex min-h-[100dvh] flex-col gap-3"
        aria-busy="true"
        aria-label={t("rb.state.loading")}
      >
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-20 w-full rounded-lg" />
        ))}
      </div>
    );
  if (data.isEmpty)
    return (
      <EmptyState
        icon={<SearchX />}
        title={t("rb.state.emptyTitle")}
        body={t("rb.state.emptyBody")}
        action={
          <Button variant="secondary" icon={<RotateCcw />} onClick={data.refetch}>
            {t("rb.state.retry")}
          </Button>
        }
      />
    );
  return <>{children}</>;
}

/** What each status means for an analysis (shown behind a disclosure). */
export function StatusLegend() {
  const { t } = useI18n();
  const shown: EffectiveStatus[] = [
    "applied",
    "applied_illustrative",
    "advisory",
    "system",
    "legal_review",
    "draft",
    "archived",
  ];
  return (
    <details className="group rounded-lg border border-border bg-surface px-4 py-3 text-sm">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-medium text-fg outline-none focus-visible:ring-2 focus-visible:ring-focus">
        {t("rb.legend.title")}
        <ChevronDown
          aria-hidden="true"
          className="size-4 shrink-0 text-fg-muted transition-transform group-open:rotate-180"
        />
      </summary>
      <dl className="mt-3 grid gap-x-4 gap-y-2.5 sm:grid-cols-[minmax(0,200px)_1fr]">
        {shown.map((s) => (
          <div key={s} className="contents">
            <dt>
              <StatusBadge status={s} />
            </dt>
            <dd className="text-fg-muted">{t(statusHintKey(s))}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

/** The source verification state, kept light (an outline label; green only when the text was actually read). */
export function SourceCheckBadge({ state }: { state: string | null | undefined }) {
  const { t } = useI18n();
  const s = state || "not_verified";
  const k = `rb.srcv.${s}` as TKey;
  const tone = sourceCheckTone(s);
  return (
    <Badge variant={tone === "green" ? "green" : tone === "amber" ? "amber" : "outline"}>
      {t(k) === k ? s : t(k)}
    </Badge>
  );
}

/** One light line instead of coverage tables: what is checked, advisory and listed for reference today. */
export function RulebookSummary({
  totals,
  className,
}: {
  totals: RulebookData["totals"];
  className?: string;
}) {
  const { t } = useI18n();
  return (
    <p className={className ?? "text-sm text-fg-muted"} data-testid="coverage-summary">
      {t("rb.summary", {
        checked: totals.applied,
        advisory: totals.advisory,
        reference: totals.notApplied,
      })}
    </p>
  );
}
