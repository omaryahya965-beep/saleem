// The creator shell's plan-and-usage card at the foot of the sidebar: the plan's name and this month's checks against
// the plan's allowance, both from my_subscription() (never an invented number). The whole card is the billing entry.
import { Link } from "@tanstack/react-router";
import { ArrowUpLeft } from "lucide-react";
import { useI18n } from "@/i18n";
import { useMySubscription } from "@/lib/api/billing";
import { cn } from "@/lib/utils";
import { isActive, type NavEntry } from "./navModel";

export function PlanCard({
  entry,
  pathname,
  onNavigate,
}: {
  entry: NavEntry;
  pathname: string;
  onNavigate?: () => void;
}) {
  const { t, lang } = useI18n();
  const sub = useMySubscription(null);
  const active = isActive(entry, pathname);
  const plan = sub.data?.plan;
  const checks = sub.data?.usage.analysis;
  const limit = checks?.limit ?? null;
  const used = checks?.used ?? 0;
  const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const free = plan?.id === "free";
  return (
    <Link
      to={entry.to}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      data-testid={`nav-${entry.key}`}
      className={cn(
        "group flex flex-col gap-2 rounded-[14px] border p-3 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-green",
        active
          ? "border-green/40 bg-green-bg"
          : "border-border bg-surface hover:border-line-strong",
      )}
    >
      <span className="flex items-center justify-between gap-2">
        <span className="min-w-0">
          <span className="block text-[11px] text-fg-muted">{t("work.shell.planLabel")}</span>
          <span className="block truncate font-semibold text-fg">
            {plan ? (lang === "ar" ? plan.name_ar : plan.name_en) : "…"}
          </span>
        </span>
        <span
          className={cn(
            "inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold",
            free ? "bg-green text-white" : "text-green group-hover:underline",
          )}
        >
          {free ? t("work.shell.planUpgrade") : t("work.shell.planManage")}
          {free && <ArrowUpLeft aria-hidden="true" className="size-3.5 ltr:-scale-x-100" />}
        </span>
      </span>
      {checks && (
        <span className="flex flex-col gap-1.5">
          {limit !== null && (
            <span
              className="h-1.5 overflow-hidden rounded-full bg-sunken"
              role="meter"
              aria-valuemin={0}
              aria-valuemax={limit}
              aria-valuenow={used}
              aria-label={t("work.shell.planChecks", { used, limit })}
            >
              <span
                className={cn(
                  "block h-full rounded-full",
                  pct >= 90 ? "bg-red" : pct >= 70 ? "bg-amber" : "bg-green",
                )}
                style={{ width: `${Math.max(pct, used ? 4 : 0)}%` }}
              />
            </span>
          )}
          <span className="text-xs text-fg-muted tabular-nums">
            {limit !== null
              ? t("work.shell.planChecks", { used, limit })
              : t("work.shell.planChecksUnlimited", { used })}
          </span>
        </span>
      )}
    </Link>
  );
}
