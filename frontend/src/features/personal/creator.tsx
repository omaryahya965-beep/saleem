// Shared building blocks of the creator (individual) product: one vocabulary for an ad's state, the one action that
// moves it forward, the check → understand → fix → recheck loop, previews and the plan summary. Every value shown is
// read from the server; nothing here invents a number.
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  CircleCheck,
  FileText,
  Film,
  Image as ImageIcon,
  RefreshCw,
  ScanSearch,
  Sparkles,
  Wand2,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Skeleton, StatusChip, toast } from "@/components/ui";
import { useI18n, type TKey } from "@/i18n";
import { retrySubmission, startAnalysis } from "@/lib/api/data";
import type { PromotionListItem } from "@/lib/api/promotions";
import { fetchPersonalAllowances, type VersionCard } from "@/lib/api/personal";
import { fileGone } from "@/features/reports/model";
import { useUsage } from "@/features/settings/UsageMeter";
import { cn } from "@/lib/utils";

export type ResultKey =
  "none" | "unchecked" | "running" | "failed" | "ready" | "needs_fixes" | "review";

/** The personal result of an advertisement: the automated result of its current version (never an approval). */
export function personalResult(p: Pick<PromotionListItem, "current">): {
  key: ResultKey;
  tone: "neutral" | "processing" | "violation" | "ready" | "warning";
} {
  const v = p.current;
  if (!v) return { key: "none", tone: "neutral" };
  if (v.status === "failed") return { key: "failed", tone: "violation" };
  // D219: a version that was uploaded but never sent for analysis is «not checked», not «being checked».
  // One that was started (it waits for its original file, or for a worker) is followed, not started.
  if (v.status === "queued" && !v.attempts) return { key: "unchecked", tone: "neutral" };
  if (v.status !== "done") return { key: "running", tone: "processing" };
  if (v.overall_status === "ready") return { key: "ready", tone: "ready" };
  if (v.overall_status === "needs_fixes") return { key: "needs_fixes", tone: "violation" };
  return { key: "review", tone: "warning" };
}

/** Where an ad is in the creator loop. */
export type LoopStage = "check" | "understand" | "fix" | "recheck";
export const LOOP: LoopStage[] = ["check", "understand", "fix", "recheck"];

/**
 * The one action that moves an ad forward:
 * - needs fixes / manual check → open SALEEM Fix;
 * - failed or never started → start the check again (in place);
 * - running → follow the check;
 * - no issues → open it (download, share).
 */
export type AdAction =
  | { kind: "fix"; to: "/promotions/$id/fix" }
  | { kind: "retry" | "start"; versionId: string }
  | { kind: "follow" | "open"; to: "/promotions/$id" };

export function adAction(p: Pick<PromotionListItem, "current">): AdAction {
  const r = personalResult(p).key;
  // The file was deleted (24 h): nothing is left to check. The ad's page offers to upload it again.
  if (p.current && fileGone(p.current) && (r === "failed" || r === "unchecked"))
    return { kind: "open", to: "/promotions/$id" };
  if (r === "needs_fixes" || r === "review") return { kind: "fix", to: "/promotions/$id/fix" };
  if (r === "failed" && p.current) return { kind: "retry", versionId: p.current.id };
  if (r === "unchecked" && p.current) return { kind: "start", versionId: p.current.id };
  if (r === "running") return { kind: "follow", to: "/promotions/$id" };
  return { kind: "open", to: "/promotions/$id" };
}

/**
 * Starts the check of a version: retry a failed run or start one never sent. A finished check is not repeated here:
 * the version has not changed, so its saved result stands (D273).
 */
export function useRecheck() {
  const { t } = useI18n();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ versionId, mode }: { versionId: string; mode: "retry" | "start" }) =>
      mode === "retry" ? retrySubmission(versionId) : startAnalysis(versionId),
    onSuccess: () => toast.message(t("me.action.recheckStarted")),
    onError: () => toast.error(t("personalAd.reanalyzeFailed")),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ["promotion"] });
      void qc.invalidateQueries({ queryKey: ["report"] });
      void qc.invalidateQueries({ queryKey: ["submission"] });
      void qc.invalidateQueries({ queryKey: ["usage"] });
      void qc.invalidateQueries({ queryKey: ["billing"] });
    },
  });
}

/** The row button for an ad's next action (used by the home and by «إعلاناتي»). */
export function AdActionButton({
  promotion: p,
  recheck,
  className,
}: {
  promotion: Pick<PromotionListItem, "id" | "current">;
  recheck: ReturnType<typeof useRecheck>;
  className?: string;
}) {
  const { t } = useI18n();
  const a = adAction(p);
  const base = cn(
    "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green [&_svg]:size-4",
    className,
  );
  if (a.kind === "fix")
    return (
      <Link
        to={a.to}
        params={{ id: p.id }}
        className={cn(base, "bg-green-bg text-green hover:bg-green hover:text-white")}
        data-testid="ad-action-fix"
      >
        <Wand2 aria-hidden="true" />
        {t("me.action.fix")}
      </Link>
    );
  if (a.kind === "retry" || a.kind === "start") {
    const busy = recheck.isPending && recheck.variables?.versionId === a.versionId;
    return (
      <button
        type="button"
        disabled={busy}
        aria-busy={busy || undefined}
        onClick={() =>
          recheck.mutate({ versionId: a.versionId, mode: a.kind as "retry" | "start" })
        }
        className={cn(
          base,
          "border border-green/40 bg-surface text-green hover:bg-green-bg disabled:opacity-60",
        )}
        data-testid="ad-action-recheck"
      >
        <RefreshCw aria-hidden="true" className={cn(busy && "animate-spin")} />
        {a.kind === "retry" ? t("me.action.retry") : t("me.action.start")}
      </button>
    );
  }
  return (
    <Link
      to="/promotions/$id"
      params={{ id: p.id }}
      className={cn(base, "border border-border-strong bg-surface text-ink hover:bg-sunken")}
    >
      {a.kind === "follow" ? t("me.action.follow") : t("me.action.open")}
      <ArrowLeft aria-hidden="true" className="ltr:rotate-180" />
    </Link>
  );
}

/** Result chip of an ad, with the personal vocabulary («يحتاج تصحيحاً», «لا ملاحظات», …). */
export function ResultChip({
  promotion,
  archived,
}: {
  promotion: Pick<PromotionListItem, "current">;
  archived?: boolean;
}) {
  const { t } = useI18n();
  const r = personalResult(promotion);
  return (
    <StatusChip tone={archived ? "neutral" : r.tone} size="sm">
      {archived ? t("library.f.archived") : t(`personal.result.${r.key}` as TKey)}
    </StatusChip>
  );
}

/** «2 مخالفات · 1 تنبيه» from the latest run's real findings, or «لا ملاحظات». Null when there is no finished run. */
export function findingsLine(
  card: VersionCard | undefined,
  key: ResultKey,
  t: (k: TKey, p?: Record<string, string | number>) => string,
): string | null {
  if (!card || card.violations === null) return null;
  if (!["ready", "needs_fixes", "review"].includes(key)) return null;
  const v = card.violations;
  const w = card.warnings ?? 0;
  if (v + w === 0) return t("personal.home.recent.clean");
  return t("me.findings", { v, w });
}

const clock = (s: number) => {
  const n = Math.round(s);
  return `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
};

/** Real preview of the version (signed thumbnail) with its duration, or a calm icon tile for its media kind. */
export function AdThumb({
  card,
  title,
  kind,
  className,
}: {
  card?: VersionCard;
  title: string;
  kind: string | null;
  className?: string;
}) {
  const { t } = useI18n();
  const Icon = kind === "image" ? ImageIcon : kind === "video" ? Film : FileText;
  return (
    <span
      className={cn(
        "relative grid h-14 w-[72px] shrink-0 place-items-center overflow-hidden rounded-[12px] border border-border bg-[linear-gradient(135deg,var(--green-bg),var(--surface-sunken))] text-green",
        className,
      )}
    >
      {card?.previewUrl ? (
        <img
          src={card.previewUrl}
          alt={t("personal.home.recent.preview", { title })}
          loading="lazy"
          className="size-full object-cover"
        />
      ) : (
        <Icon aria-hidden="true" className="size-6 opacity-80" />
      )}
      {card?.durationSeconds ? (
        <span
          dir="ltr"
          className="absolute end-1 bottom-1 rounded bg-ink/75 px-1 text-[11px] leading-4 font-medium text-white tabular-nums"
        >
          {clock(card.durationSeconds)}
        </span>
      ) : null}
    </span>
  );
}

/**
 * The creator loop — افحص · افهم · صحّح · أعد الفحص. Compact and decorative-free: it tells a first-time user what the
 * product does in four words, and (with `at`) where the current ad stands.
 */
export function CreatorLoop({
  at,
  className,
  tone = "light",
}: {
  at?: LoopStage;
  className?: string;
  tone?: "light" | "dark";
}) {
  const { t } = useI18n();
  const idx = at ? LOOP.indexOf(at) : -1;
  const icons: Record<LoopStage, ReactNode> = {
    check: <ScanSearch />,
    understand: <CircleCheck />,
    fix: <Wand2 />,
    recheck: <RefreshCw />,
  };
  return (
    <ol
      className={cn("flex flex-wrap items-center gap-x-1.5 gap-y-2 text-sm", className)}
      aria-label={t("me.loop.label")}
      data-testid="creator-loop"
    >
      {LOOP.map((s, i) => {
        const done = idx >= 0 && i < idx;
        const current = i === idx;
        return (
          <li key={s} className="flex items-center gap-1.5">
            <span
              aria-current={current ? "step" : undefined}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-full px-3 font-medium [&_svg]:size-4",
                tone === "dark"
                  ? current
                    ? "bg-mint text-ink"
                    : "bg-white/10 text-white/90"
                  : current
                    ? "bg-green text-white"
                    : done
                      ? "bg-green-bg text-green"
                      : "bg-sunken text-fg-muted",
              )}
            >
              {icons[s]}
              {t(`me.loop.${s}` as TKey)}
            </span>
            {i < LOOP.length - 1 && (
              <ArrowLeft
                aria-hidden="true"
                className={cn(
                  "size-3.5 ltr:rotate-180",
                  tone === "dark" ? "text-white/40" : "text-fg-muted/60",
                )}
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** A thin meter with its label and «used / limit». */
function Meter({ label, used, limit }: { label: string; used: number; limit: number }) {
  const ratio = limit ? Math.min(1, used / limit) : 1;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="text-fg">{label}</span>
        <span className="text-xs text-fg-muted tabular-nums" dir="ltr">
          {used} / {limit}
        </span>
      </div>
      <span
        className="block h-1.5 overflow-hidden rounded-full bg-sunken"
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={limit}
        aria-valuenow={used}
      >
        <span
          className={cn(
            "block h-full rounded-full",
            ratio >= 1 ? "bg-red" : ratio >= 0.8 ? "bg-amber" : "bg-green",
          )}
          style={{ width: `${Math.max(ratio * 100, used > 0 ? 4 : 0)}%` }}
        />
      </span>
    </div>
  );
}

/**
 * The plan, simply: its name, the checks used this month (the one number a creator watches), when it renews, and —
 * folded — the AI tool allowances. Links to /billing. All numbers come from `my_usage` and `personal_ai_allowances`.
 */
export function PlanSummary({ demo, className }: { demo?: boolean; className?: string }) {
  const { t, lang, formatDate } = useI18n();
  const usage = useUsage();
  const allowances = useQuery({
    queryKey: ["personal", "allowances"],
    queryFn: fetchPersonalAllowances,
  });
  const u = usage.data;
  return (
    <section
      aria-labelledby="plan-summary-title"
      className={cn(
        "flex flex-col gap-4 rounded-[20px] border border-border bg-surface p-5",
        className,
      )}
      data-testid="personal-allowance"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h2 id="plan-summary-title" className="text-xs font-medium text-fg-muted">
            {t("me.plan.title")}
          </h2>
          {usage.isPending ? (
            <Skeleton className="mt-1 h-6 w-28" />
          ) : (
            <p className="text-lg font-bold text-ink">
              {u ? (lang === "ar" ? u.plan_name_ar : u.plan_name_en) : "—"}
            </p>
          )}
        </div>
        <Link
          to="/billing"
          className="shrink-0 rounded-full border border-border-strong px-3 py-1.5 text-xs font-bold text-ink hover:bg-sunken focus-visible:outline-2 focus-visible:outline-green"
          data-testid="plan-manage"
        >
          {t("me.plan.manage")}
        </Link>
      </div>
      {u ? (
        <div className="flex flex-col gap-1.5">
          <Meter label={t("me.plan.checks")} used={u.used} limit={u.monthly_checks} />
          <p className="text-xs text-fg-muted">
            {u.monthly_checks && u.used >= u.monthly_checks
              ? t("plans.exhausted")
              : t("me.plan.left", {
                  n: Math.max(0, u.monthly_checks - u.used),
                  date: formatDate(u.period_end),
                })}
          </p>
        </div>
      ) : usage.isPending ? (
        <Skeleton className="h-10" />
      ) : null}
      {allowances.data ? (
        <details className="group border-t border-border pt-3">
          <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-medium text-ink [&::-webkit-details-marker]:hidden">
            <span className="flex items-center gap-1.5">
              <Sparkles aria-hidden="true" className="size-4 text-green" />
              {t("me.plan.ai")}
            </span>
            <ArrowLeft
              aria-hidden="true"
              className="size-4 -rotate-90 text-fg-muted transition-transform group-open:rotate-90 ltr:rotate-180"
            />
          </summary>
          <div className="mt-3 flex flex-col gap-3">
            {(["correction", "script", "ask"] as const).map((k) => (
              <Meter
                key={k}
                label={t(`me.plan.cap.${k}` as TKey)}
                used={allowances.data![k].used}
                limit={allowances.data![k].limit}
              />
            ))}
            {demo && (
              <p className="text-xs leading-relaxed text-fg-muted">{t("personal.allowanceDemo")}</p>
            )}
          </div>
        </details>
      ) : null}
    </section>
  );
}

/** True below the shell's desktop breakpoint (768 px), where a page's sticky action belongs in MobileActionBar. */
export function useIsMobile() {
  const query = "(max-width: 767px)";
  const [mobile, setMobile] = useState(() =>
    typeof window === "undefined" ? false : window.matchMedia(query).matches,
  );
  useEffect(() => {
    const m = window.matchMedia(query);
    const on = () => setMobile(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return mobile;
}
