// D239 / ENTRY redesign: the account's plan page (C4) for the ACTIVE workspace — personal (individual plans) or the
// selected organisation (business plans). Everything is read from my_subscription / plan_catalog / billing_history,
// so the numbers are the server's (the same entitlements ai_reserve enforces). Plan changes go through the simulated
// checkout RPC: an order summary with 15% VAT, then simulate_checkout writes a «simulated_paid» invoice. No card data,
// no payment provider. Organisation billing is managed by owner/admin only (the server checks too); others read.
// The order summary mirrors simulate_checkout exactly (planChangeKind: interval switches, trials, scheduled
// downgrades), seats are shown against the limit that applies to new members, a plan too small for the team cannot be
// chosen (code:seats_over_limit), a scheduled downgrade can be undone, and server codes map to messages.
// ENTRY (§8): /billing?plan=&interval= is the paid-plan path from /pricing and the sign-in / sign-up entry: the order
// summary opens for that plan; a plan of the other account type offers to switch to (or create) the right workspace.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { ArrowLeft, Building2, Check, FlaskConical, ShoppingBag, UserRound } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  Badge,
  Button,
  Card,
  CardTitle,
  Dialog,
  EmptyState,
  ErrorState,
  Page,
  PageHeader,
  Skeleton,
} from "@/components/ui";
import { useI18n, type TKey } from "@/i18n";
import { PERSONAL, useOrgPicker } from "@/features/libraries/orgPicker";
import { planFeatureLines } from "@/features/pricing/planModel";
import {
  amountDueNow,
  billingErrorMessage,
  billingKey,
  planChangeKind,
  planPrice,
  seatsOver,
  simulateCancel,
  simulateCheckout,
  simulateResume,
  useBillingHistory,
  useMySubscription,
  usePlanCatalog,
  withVat,
  type MySubscription,
  type Plan,
  type PlanInterval,
  type UsageCapability,
} from "@/lib/api/billing";
import { cn } from "@/lib/utils";

// "voice" is not listed: no server voice provider consumes that allowance (voice-overs are recorded or generated in
// the browser), so a meter would suggest a metered AI feature that does not exist.
const USAGE_ORDER: UsageCapability[] = [
  "analysis",
  "correction",
  "script",
  "ask",
  "rule_draft",
  "rule_test",
];

function useSar() {
  const { lang, formatNumber } = useI18n();
  return (n: number) =>
    `${formatNumber(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${lang === "ar" ? "ر.س" : "SAR"}`;
}

function UsageMeter({ label, used, limit }: { label: string; used: number; limit: number | null }) {
  const { t, formatNumber } = useI18n();
  const pct = limit && limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  return (
    <div className="flex flex-col gap-1.5" data-testid="usage-row">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="font-medium text-fg">{label}</span>
        <span className="tabular-nums text-fg-muted">
          {limit === null
            ? t("billing.usage.unlimited", { used: formatNumber(used) })
            : t("billing.usage.of", { used: formatNumber(used), limit: formatNumber(limit) })}
        </span>
      </div>
      {limit !== null && (
        <div
          className="h-1.5 overflow-hidden rounded-full bg-sunken"
          role="progressbar"
          aria-label={label}
          aria-valuenow={used}
          aria-valuemin={0}
          aria-valuemax={limit}
        >
          <div
            className={cn(
              "h-full rounded-full",
              pct >= 90 ? "bg-red" : pct >= 70 ? "bg-amber" : "bg-green",
            )}
            style={{ width: `${pct}%` }}
          />
        </div>
      )}
    </div>
  );
}

function CurrentPlan({ sub, org }: { sub: MySubscription; org: string | null }) {
  const { t, lang, formatDate, formatNumber } = useI18n();
  const qc = useQueryClient();
  const catalog = usePlanCatalog();
  const s = sub.subscription;
  const scheduled = s?.scheduled_plan
    ? (catalog.data ?? []).find((p) => p.id === s.scheduled_plan)
    : undefined;
  const scheduledName = scheduled
    ? lang === "ar"
      ? scheduled.name_ar
      : scheduled.name_en
    : s?.scheduled_plan;
  const name = lang === "ar" ? sub.plan.name_ar : sub.plan.name_en;
  const interval: PlanInterval = s?.interval ?? "month";
  const price = interval === "year" ? sub.plan.price_yearly_sar : sub.plan.price_monthly_sar;
  const refresh = () => qc.invalidateQueries({ queryKey: billingKey(org) });
  const cancel = useMutation({
    mutationFn: () => simulateCancel(org),
    onSuccess: () => {
      toast.success(t("billing.cancelled"));
      void refresh();
    },
    onError: (e) => toast.error(billingErrorMessage(e, t)),
  });
  const resume = useMutation({
    mutationFn: () => simulateResume(org),
    onSuccess: () => {
      toast.success(s?.cancel_at_period_end ? t("billing.resumed") : t("billing.kept"));
      void refresh();
    },
    onError: (e) => toast.error(billingErrorMessage(e, t)),
  });
  const status = s?.status ?? "none";
  const end = s?.current_period_end ? formatDate(s.current_period_end) : null;
  const asPlan = {
    ...sub.plan,
    limits: sub.entitlements.limits,
    features: sub.entitlements.features,
  } as Plan;
  const lines = planFeatureLines(asPlan, t);
  return (
    <Card className="flex flex-col gap-0 overflow-hidden p-0" data-testid="billing-current">
      <div className="flex flex-col gap-5 bg-forest p-6 text-cream sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <p className="text-sm text-cream/65">{t("billing.current")}</p>
            <h2
              className={cn(
                "text-3xl font-bold",
                lang === "ar" ? "font-display" : "tracking-tight",
              )}
              data-testid="billing-plan-name"
            >
              {name}
            </h2>
            <p className="text-cream/80 tabular-nums">
              {price === null
                ? t("billing.custom")
                : price === 0
                  ? t("billing.free")
                  : `${formatNumber(price)} ${interval === "year" ? t("billing.perYear") : t("billing.perMonth")}`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant={status === "active" ? "green" : status === "trialing" ? "outline" : "amber"}
              className={status === "trialing" ? "border-cream/30 text-cream" : undefined}
            >
              {t(`billing.status.${status}` as TKey)}
            </Badge>
            {s?.simulated && (
              <Badge variant="inverse" className="gap-1 bg-white/10 text-cream">
                <FlaskConical aria-hidden="true" className="size-3.5" />
                {t("billing.workspace.simulatedTag")}
              </Badge>
            )}
          </div>
        </div>
        {(end || (s?.status === "trialing" && s.trial_ends_at) || s?.scheduled_plan) && (
          <ul className="flex flex-col gap-1 border-t border-cream/15 pt-4 text-sm text-cream/75">
            {s?.status === "trialing" && s.trial_ends_at && (
              <li>{t("billing.trialEnds", { date: formatDate(s.trial_ends_at) })}</li>
            )}
            {end && (
              <li>
                {s?.cancel_at_period_end || s?.status === "canceled"
                  ? t("billing.ends", { date: end })
                  : t("billing.renews", { date: end })}
              </li>
            )}
            {s?.scheduled_plan && end && (
              <li className="font-medium text-gold">
                {t("billing.scheduled", { plan: scheduledName ?? s.scheduled_plan, date: end })}
              </li>
            )}
          </ul>
        )}
      </div>
      <div className="flex flex-col gap-4 p-6 sm:p-7">
        <p className="text-sm font-bold text-fg">{t("billing.includes")}</p>
        <ul className="grid gap-2 text-sm sm:grid-cols-2">
          {lines.map((l) => (
            <li key={l} className="flex items-start gap-2">
              <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-green" />
              {l}
            </li>
          ))}
        </ul>
        {sub.can_manage &&
          s &&
          (s.status === "active" || s.status === "trialing") &&
          (price ?? 0) > 0 && (
            <div className="border-t border-border pt-4">
              {s.scheduled_plan && !s.cancel_at_period_end ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => resume.mutate()}
                  disabled={resume.isPending}
                  data-testid="billing-keep-plan"
                >
                  {t("billing.keepPlan")}
                </Button>
              ) : s.cancel_at_period_end ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => resume.mutate()}
                  disabled={resume.isPending}
                >
                  {t("billing.resume")}
                </Button>
              ) : (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => cancel.mutate()}
                  disabled={cancel.isPending}
                  data-testid="billing-cancel"
                >
                  {t("billing.cancel")}
                </Button>
              )}
            </div>
          )}
        {!sub.can_manage && <p className="text-sm text-fg-muted">{t("billing.readOnly")}</p>}
      </div>
    </Card>
  );
}

function Usage({ sub, org }: { sub: MySubscription; org: string | null }) {
  const { t } = useI18n();
  const rows = USAGE_ORDER.map((k) => ({ k, u: sub.usage[k] })).filter(
    (r): r is { k: UsageCapability; u: { used: number; limit: number | null } } =>
      Boolean(r.u) && (r.u!.limit === null || r.u!.limit > 0 || r.u!.used > 0),
  );
  return (
    <Card className="flex flex-col gap-5" data-testid="billing-usage">
      <div>
        <CardTitle>{t("billing.usage.title")}</CardTitle>
        <p className="mt-1 text-sm text-fg-muted">{t("billing.usage.body")}</p>
      </div>
      <div className="flex flex-col gap-4">
        {rows.map((r) => (
          <UsageMeter
            key={r.k}
            label={t(`billing.usage.${r.k}` as TKey)}
            used={Number(r.u.used)}
            limit={r.u.limit === null ? null : Number(r.u.limit)}
          />
        ))}
        {org && <Seats e={sub.entitlements} />}
      </div>
    </Card>
  );
}

/** Seats against the limit for NEW members (the smaller scheduled plan's while a downgrade is pending). */
function Seats({ e }: { e: MySubscription["entitlements"] }) {
  const { t, formatNumber } = useI18n();
  const limit = e.seat_limit === undefined ? e.seats : e.seat_limit;
  const reserved = e.seats_reserved ?? 0;
  const over = limit !== null && e.seats_used > limit;
  const full = limit !== null && !over && e.seats_used + reserved >= limit;
  return (
    <div
      className="flex flex-col gap-1.5 border-t border-border pt-4 text-sm"
      data-testid="billing-seats"
    >
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-medium text-fg">{t("billing.usage.seats")}</span>
        <span className="tabular-nums text-fg-muted">
          {limit === null
            ? formatNumber(e.seats_used)
            : t("billing.usage.seatsOf", {
                used: formatNumber(e.seats_used),
                limit: formatNumber(limit),
              })}
        </span>
      </div>
      {reserved > 0 && (
        <p className="text-xs text-fg-muted">
          {t("billing.usage.seatsReserved", { n: formatNumber(reserved) })}
        </p>
      )}
      {over && limit !== null && (
        <p className="text-xs text-amber-text" data-testid="billing-seats-over">
          {t("billing.usage.seatsOver", {
            used: formatNumber(e.seats_used),
            limit: formatNumber(limit),
          })}
        </p>
      )}
      {full && (
        <p className="text-xs text-amber-text" data-testid="billing-seats-full">
          {t("billing.usage.seatsFull")}
        </p>
      )}
      <p className="text-xs text-fg-muted">{t("billing.usage.seatsNote")}</p>
    </div>
  );
}

function Checkout({
  plan,
  interval,
  org,
  sub,
  onClose,
}: {
  plan: Plan | null;
  interval: PlanInterval;
  org: string | null;
  sub: MySubscription;
  onClose: () => void;
}) {
  const { t, lang, formatNumber } = useI18n();
  const sar = useSar();
  const qc = useQueryClient();
  const price = plan ? (planPrice(plan, interval) ?? 0) : 0;
  // Mirrors simulate_checkout: downgrades are scheduled for the period end (nothing due now); checkouts and upgrades
  // are charged now and start a new period.
  const change = plan ? planChangeKind(sub, plan, interval) : "current";
  const downgrade = change === "downgrade";
  const money = withVat(plan ? amountDueNow(change, plan, interval) : 0);
  const over = plan && org ? seatsOver(sub.entitlements.seats_used, plan) : 0;
  const go = useMutation({
    mutationFn: () => simulateCheckout(plan!.id, interval, org),
    onSuccess: (r) => {
      toast.success(
        downgrade || !r.invoice?.invoice_no
          ? t("billing.checkout.doneScheduled")
          : t("billing.checkout.done", { invoice: r.invoice.invoice_no }),
      );
      void qc.invalidateQueries({ queryKey: billingKey(org) });
      void qc.invalidateQueries({ queryKey: ["usage"] });
      onClose();
    },
    onError: (e) => toast.error(billingErrorMessage(e, t)),
  });
  return (
    <Dialog
      open={Boolean(plan)}
      onOpenChange={(o) => !o && onClose()}
      title={t("billing.checkout.title")}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            {t("billing.checkout.cancel")}
          </Button>
          <Button
            onClick={() => go.mutate()}
            disabled={go.isPending || over > 0 || change === "current" || change === "contact"}
            data-testid="checkout-confirm"
          >
            {t("billing.checkout.confirm")}
          </Button>
        </div>
      }
    >
      {plan && (
        <div className="flex flex-col gap-4" data-testid="checkout-summary">
          <div className="flex items-start justify-between gap-3 rounded-[14px] bg-sunken p-4">
            <div>
              <p className="text-lg font-bold text-fg">
                {lang === "ar" ? plan.name_ar : plan.name_en}
              </p>
              <p className="text-sm text-fg-muted">
                {t(`billing.plans.interval.${interval}`)} · {t(`billing.change.kind.${change}`)}
              </p>
            </div>
            <p className="text-end text-sm text-fg-muted tabular-nums">
              {formatNumber(Number(plan.limits.analysis ?? 0))}{" "}
              {t("billing.plans.allowance.analysis")}
            </p>
          </div>
          <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 text-sm">
            <dt className="text-fg-muted">{t("billing.checkout.dueNow")}</dt>
            <dd className="tabular-nums">{sar(money.amount)}</dd>
            <dt className="text-fg-muted">{t("billing.checkout.vat")}</dt>
            <dd className="tabular-nums">{sar(money.vat)}</dd>
            <dt className="border-t border-border pt-2 font-bold">{t("billing.checkout.total")}</dt>
            <dd
              className="border-t border-border pt-2 text-lg font-bold tabular-nums"
              data-testid="checkout-total"
            >
              {sar(money.total)}
            </dd>
          </dl>
          {price > 0 && (
            <p className="text-sm text-fg-muted" data-testid="checkout-renewal">
              {t("billing.checkout.renewsAt", { total: sar(withVat(price).total) })}
            </p>
          )}
          {downgrade && (
            <p className="text-sm text-fg-muted">{t("billing.checkout.downgradeNote")}</p>
          )}
          {change === "upgrade" && (
            <p className="text-sm text-fg-muted">{t("billing.checkout.noProration")}</p>
          )}
          {over > 0 && (
            <p
              role="alert"
              className="rounded-md bg-red-bg px-3 py-2 text-sm text-red-text"
              data-testid="checkout-seats-blocked"
            >
              {t("billing.checkout.seatsBlocked", {
                used: formatNumber(sub.entitlements.seats_used),
                limit: formatNumber(plan?.seats ?? 0),
                n: formatNumber(over),
              })}
            </p>
          )}
          <p className="flex items-start gap-2 rounded-md bg-amber-bg px-3 py-2 text-sm text-amber-text">
            <FlaskConical aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            {t("billing.checkout.simulated")}
          </p>
        </div>
      )}
    </Dialog>
  );
}

function ChangePlan({
  sub,
  org,
  initialPlan,
  initialInterval,
}: {
  sub: MySubscription;
  org: string | null;
  initialPlan?: string;
  initialInterval?: PlanInterval;
}) {
  const { t, lang, formatNumber } = useI18n();
  const catalog = usePlanCatalog();
  const [interval, setBillingInterval] = useState<PlanInterval>(
    initialInterval ?? sub.subscription?.interval ?? "month",
  );
  const [chosen, setChosen] = useState<Plan | null>(null);
  const audience = org ? "business" : "individual";
  const plans = (catalog.data ?? []).filter((p) => p.audience === audience);
  // Opened from /pricing or the plan entry (?plan=): the order summary opens once for that plan.
  useEffect(() => {
    if (!initialPlan || !catalog.data || !sub.can_manage) return;
    const p = catalog.data.find(
      (x) => x.id === initialPlan && x.audience === audience && !x.contact_sales,
    );
    if (p && planChangeKind(sub, p, initialInterval ?? interval) !== "current") setChosen(p);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- opens once per ?plan= link
  }, [initialPlan, catalog.data, audience]);
  return (
    <section
      className="flex flex-col gap-4"
      data-testid="billing-change"
      aria-labelledby="billing-change-title"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="billing-change-title" className="text-xl font-bold text-fg">
            {t("billing.change.title")}
          </h2>
          <p className="mt-1 text-sm text-fg-muted">{t("billing.change.body")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/pricing"
            search={{ audience } as never}
            className="inline-flex items-center gap-1 text-sm font-medium text-green underline-offset-4 hover:underline"
          >
            {t("billing.workspace.compareAll")}
            <ArrowLeft aria-hidden="true" className="size-4 ltr:rotate-180" />
          </Link>
          <div
            role="radiogroup"
            aria-label={t("billing.plans.interval.label")}
            className="inline-flex rounded-full bg-sunken p-1"
          >
            {(["month", "year"] as const).map((i) => (
              <button
                key={i}
                type="button"
                role="radio"
                aria-checked={interval === i}
                onClick={() => setBillingInterval(i)}
                className={cn(
                  "h-9 rounded-full px-4 text-sm font-medium",
                  interval === i ? "bg-surface text-fg shadow-sm" : "text-fg-muted",
                )}
              >
                {t(`billing.plans.interval.${i}`)}
              </button>
            ))}
          </div>
        </div>
      </div>
      {catalog.isError ? (
        <ErrorState
          title={t("billing.plans.error")}
          onRetry={() => void catalog.refetch()}
          retryLabel={t("billing.plans.retry")}
        />
      ) : !catalog.data ? (
        <Skeleton className="h-48" />
      ) : (
        <ul className={cn("grid gap-4", plans.length >= 3 ? "md:grid-cols-3" : "md:grid-cols-2")}>
          {plans.map((p) => {
            const kind = planChangeKind(sub, p, interval);
            const current = kind === "current";
            const price = planPrice(p, interval);
            const over = org ? seatsOver(sub.entitlements.seats_used, p) : 0;
            const tagline = lang === "ar" ? p.tagline_ar : p.tagline_en;
            return (
              <li
                key={p.id}
                className={cn(
                  "flex flex-col gap-4 rounded-[20px] border bg-surface p-5",
                  current ? "border-green ring-1 ring-green" : "border-border",
                )}
                data-testid={`billing-plan-${p.id}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-lg font-bold text-fg">
                      {lang === "ar" ? p.name_ar : p.name_en}
                    </p>
                    {tagline && (
                      <p className="mt-0.5 text-xs leading-relaxed text-fg-muted">{tagline}</p>
                    )}
                  </div>
                  {current && <Badge variant="green">{t("billing.change.currentTag")}</Badge>}
                </div>
                <p className="flex items-baseline gap-1.5 text-fg">
                  {price === null ? (
                    <span className="text-xl font-bold">{t("billing.custom")}</span>
                  ) : price === 0 ? (
                    <span className="text-xl font-bold">{t("billing.free")}</span>
                  ) : (
                    <>
                      <span className="text-2xl font-bold tabular-nums">{formatNumber(price)}</span>
                      <span className="text-sm text-fg-muted">
                        {interval === "year" ? t("billing.perYear") : t("billing.perMonth")}
                      </span>
                    </>
                  )}
                </p>
                <ul className="flex flex-col gap-1.5 text-sm text-fg-muted">
                  {p.limits.analysis !== undefined && (
                    <li className="flex items-start gap-1.5">
                      <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-green" />
                      {p.limits.analysis === null
                        ? `${t("billing.plans.allowance.analysis")} · ${t("billing.plans.allowance.custom")}`
                        : `${formatNumber(p.limits.analysis)} ${t("billing.plans.allowance.analysis")}`}
                    </li>
                  )}
                  {planFeatureLines(p, t)
                    .slice(0, 3)
                    .map((l) => (
                      <li key={l} className="flex items-start gap-1.5">
                        <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-green" />
                        {l}
                      </li>
                    ))}
                </ul>
                {sub.can_manage && !current && !p.contact_sales && kind !== "contact" && (
                  <div className="mt-auto flex flex-col gap-1.5">
                    {over > 0 ? (
                      <p
                        className="text-xs text-amber-text"
                        data-testid={`billing-too-small-${p.id}`}
                      >
                        {t("billing.change.tooSmall", {
                          used: formatNumber(sub.entitlements.seats_used),
                        })}
                      </p>
                    ) : (
                      <p className="text-xs text-fg-muted">{t(`billing.change.kind.${kind}`)}</p>
                    )}
                    <Button
                      size="sm"
                      variant={price === 0 || kind === "downgrade" ? "secondary" : "primary"}
                      onClick={() => setChosen(p)}
                      disabled={over > 0}
                      data-testid={`billing-choose-${p.id}`}
                    >
                      {t("billing.change.choose")}
                    </Button>
                  </div>
                )}
                {p.contact_sales && (
                  <Link
                    to="/pricing"
                    search={{ audience: "business" } as never}
                    hash="enterprise"
                    className="mt-auto text-xs font-medium text-green underline-offset-4 hover:underline"
                  >
                    {t("billing.plans.ctaNote.contract")}
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <Checkout
        plan={chosen}
        interval={interval}
        org={org}
        sub={sub}
        onClose={() => setChosen(null)}
      />
    </section>
  );
}

function History({ org }: { org: string | null }) {
  const { t, formatDate, formatNumber } = useI18n();
  const q = useBillingHistory(org, true);
  const money = (n: number) =>
    formatNumber(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (
    <Card className="flex flex-col gap-4" data-testid="billing-history">
      <CardTitle>{t("billing.history.title")}</CardTitle>
      {q.isPending ? (
        <Skeleton className="h-24" />
      ) : q.isError ? (
        <ErrorState title={t("billing.errors.load")} onRetry={() => void q.refetch()} />
      ) : !q.data.length ? (
        <EmptyState title={t("billing.history.empty")} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-fg-muted">
              <tr className="border-b border-border text-start">
                {(
                  ["date", "kind", "invoice", "amount", "vatCol", "totalCol", "statusCol"] as const
                ).map((h) => (
                  <th key={h} scope="col" className="px-2 py-2 text-start font-medium">
                    {t(`billing.history.${h}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {q.data.map((e) => (
                <tr key={e.id} className="border-b border-border/60 last:border-0">
                  <td className="px-2 py-2.5">{formatDate(e.created_at)}</td>
                  <td className="px-2 py-2.5">{t(`billing.history.kinds.${e.kind}`)}</td>
                  <td className="px-2 py-2.5 font-mono text-xs" dir="ltr">
                    {e.invoice_no ?? "—"}
                  </td>
                  <td className="px-2 py-2.5 tabular-nums">{money(e.amount_sar)}</td>
                  <td className="px-2 py-2.5 tabular-nums">{money(e.vat_sar)}</td>
                  <td className="px-2 py-2.5 font-medium tabular-nums">{money(e.total_sar)}</td>
                  <td className="px-2 py-2.5">
                    {e.status === "simulated_paid"
                      ? t("billing.history.paid")
                      : t("billing.history.void")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

/**
 * ?plan= of the other account type (an individual plan while an organisation is active, or a business plan in the
 * personal space): offer to switch to the matching workspace, or create one through /welcome.
 */
function WorkspaceMismatch({ plan, interval }: { plan: Plan; interval: PlanInterval }) {
  const { t, lang } = useI18n();
  const picker = useOrgPicker();
  const navigate = useNavigate();
  const name = lang === "ar" ? plan.name_ar : plan.name_en;
  const wantsPersonal = plan.audience === "individual";
  const org =
    (picker.orgs.data ?? []).find((o) =>
      o.org_members.some(
        (m) => m.user_id === picker.userId && (m.role === "owner" || m.role === "admin"),
      ),
    ) ?? (picker.orgs.data ?? [])[0];
  const action = wantsPersonal ? (
    picker.personal.data ? (
      <Button onClick={() => picker.setOrgId(PERSONAL)} data-testid="billing-switch-personal">
        <UserRound aria-hidden="true" className="size-4" />
        {t("billing.workspace.toPersonal")}
      </Button>
    ) : (
      <Button
        onClick={() =>
          void navigate({ to: "/welcome", search: { plan: plan.id, interval } as never })
        }
      >
        {t("billing.workspace.createPersonal")}
      </Button>
    )
  ) : org ? (
    <Button onClick={() => picker.setOrgId(org.id)} data-testid="billing-switch-org">
      <Building2 aria-hidden="true" className="size-4" />
      {t("billing.workspace.toOrg", { org: org.name })}
    </Button>
  ) : (
    <Button
      onClick={() =>
        void navigate({ to: "/welcome", search: { plan: plan.id, interval } as never })
      }
    >
      {t("billing.workspace.createOrg")}
    </Button>
  );
  return (
    <div
      className="flex flex-col gap-3 rounded-[18px] border border-gold/40 bg-cream p-4 text-ink sm:flex-row sm:items-center sm:justify-between"
      data-testid="billing-mismatch"
    >
      <p className="flex items-start gap-2.5 text-sm">
        <ShoppingBag aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-gold-deep" />
        {wantsPersonal
          ? t("billing.workspace.needsPersonal", { plan: name })
          : t("billing.workspace.needsBusiness", { plan: name })}
      </p>
      {action}
    </div>
  );
}

export function BillingPage() {
  const { t } = useI18n();
  const picker = useOrgPicker();
  const search = useSearch({ strict: false }) as { plan?: string; interval?: string };
  const org = picker.mode === "organization" ? picker.orgId : null;
  // Item 15: wait for the picker (memberships included) before loading the active workspace's subscription.
  const ready = picker.ready;
  const q = useMySubscription(org, ready);
  const catalog = usePlanCatalog(Boolean(search.plan));
  const interval: PlanInterval | undefined =
    search.interval === "year" ? "year" : search.interval === "month" ? "month" : undefined;
  const wanted = search.plan
    ? catalog.data?.find((p) => p.id === search.plan && !p.contact_sales)
    : undefined;
  const mismatch =
    wanted && wanted.audience !== (org ? "business" : "individual") ? wanted : undefined;
  return (
    <Page>
      <PageHeader
        title={t("billing.title")}
        description={org ? t("billing.descOrg") : t("billing.descPersonal")}
      />
      <p
        className="mt-4 mb-6 inline-flex items-start gap-2 rounded-full bg-amber-bg px-4 py-2 text-xs text-amber-text"
        data-testid="billing-simulated"
      >
        <FlaskConical aria-hidden="true" className="mt-px size-3.5 shrink-0" />
        {t("billing.simulatedBanner")}
      </p>
      {!ready || q.isPending ? (
        <div className="grid gap-6 lg:grid-cols-[1.35fr_1fr]">
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
        </div>
      ) : q.isError ? (
        <ErrorState title={t("billing.errors.load")} onRetry={() => void q.refetch()} />
      ) : (
        <div className="flex flex-col gap-8">
          {mismatch && <WorkspaceMismatch plan={mismatch} interval={interval ?? "month"} />}
          <div className="grid items-start gap-6 lg:grid-cols-[1.35fr_1fr]">
            <CurrentPlan sub={q.data} org={org} />
            <Usage sub={q.data} org={org} />
          </div>
          <ChangePlan
            key={org ?? "personal"}
            sub={q.data}
            org={org}
            initialPlan={search.plan}
            initialInterval={interval}
          />
          {q.data.can_manage && <History org={org} />}
        </div>
      )}
    </Page>
  );
}
