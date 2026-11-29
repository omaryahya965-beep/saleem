// D239: the account's plan page (C4) for the ACTIVE workspace — personal (individual plans) or the selected
// organisation (business plans). Everything is read from my_subscription / plan_catalog / billing_history, so the
// numbers are the server's (the same entitlements ai_reserve enforces). Plan changes go through the simulated
// checkout RPC: an order summary with 15% VAT, then simulate_checkout writes a «simulated_paid» invoice. No card data,
// no payment provider. Organisation billing is managed by owner/admin only (the server checks too); others read.
// Final polish (BE): the order summary mirrors simulate_checkout exactly (planChangeKind: interval switches, trials,
// scheduled downgrades), seats are shown against the limit that applies to new members, a plan too small for the team
// cannot be chosen (code:seats_over_limit), a scheduled downgrade can be undone, and server codes map to messages.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearch } from "@tanstack/react-router";
import { Check, FlaskConical } from "lucide-react";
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
import { useOrgPicker } from "@/features/libraries/orgPicker";
import { planFeatureLines } from "@/features/pricing/PricingPage";
import {
  amountDueNow,
  billingErrorCode,
  billingKey,
  planChangeKind,
  planPrice,
  seatDetail,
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

const KNOWN_ERRORS = [
  "forbidden",
  "seat_limit",
  "seats_over_limit",
  "already_on_plan",
  "contact_sales",
  "plan_audience",
  "plan_not_available",
  "nothing_to_resume",
  "already_canceled",
  "no_subscription",
] as const;

/** The message for a billing/membership error (server code:…), with seat numbers when the server sent them. */
export function billingErrorMessage(
  e: unknown,
  t: (k: TKey, p?: Record<string, string | number>) => string,
): string {
  const code = billingErrorCode(e);
  const seats = code === "seat_limit" ? seatDetail(e) : null;
  if (seats) return t("billing.errors.seat_limit_detail", seats);
  return (KNOWN_ERRORS as readonly string[]).includes(code)
    ? t(`billing.errors.${code as (typeof KNOWN_ERRORS)[number]}`)
    : t("billing.errors.generic");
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
          className="h-2 overflow-hidden rounded-full bg-sunken"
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
  return (
    <Card className="flex flex-col gap-5" data-testid="billing-current">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <p className="text-sm text-fg-muted">{t("billing.current")}</p>
          <h2 className="text-2xl font-bold text-fg" data-testid="billing-plan-name">
            {name}
          </h2>
          <p className="text-fg-muted">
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
          >
            {t(`billing.status.${status}` as TKey)}
          </Badge>
          {s?.simulated && (
            <Badge variant="neutral" className="gap-1">
              <FlaskConical aria-hidden="true" className="size-3.5" />
              {lang === "ar" ? "تجريبي" : "Simulated"}
            </Badge>
          )}
        </div>
      </div>
      <ul className="flex flex-col gap-1 text-sm text-fg-muted">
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
          <li>{t("billing.scheduled", { plan: scheduledName ?? s.scheduled_plan, date: end })}</li>
        )}
      </ul>
      {sub.can_manage &&
        s &&
        (s.status === "active" || s.status === "trialing") &&
        (price ?? 0) > 0 && (
          <div>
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
    </Card>
  );
}

function Usage({ sub, org }: { sub: MySubscription; org: string | null }) {
  const { t, formatNumber } = useI18n();
  const rows = USAGE_ORDER.map((k) => ({ k, u: sub.usage[k] })).filter(
    (r): r is { k: UsageCapability; u: { used: number; limit: number | null } } =>
      Boolean(r.u) && (r.u!.limit === null || r.u!.limit > 0 || r.u!.used > 0),
  );
  const seats = sub.entitlements;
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
        {org && <Seats e={seats} />}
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
  const sar = (n: number) =>
    `${formatNumber(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${lang === "ar" ? "ر.س" : "SAR"}`;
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
          <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 text-sm">
            <dt className="text-fg-muted">{t("billing.checkout.plan")}</dt>
            <dd className="font-medium">{lang === "ar" ? plan.name_ar : plan.name_en}</dd>
            <dt className="text-fg-muted">{t("billing.checkout.interval")}</dt>
            <dd>{t(`web.pricing.interval.${interval}`)}</dd>
            <dt className="text-fg-muted">{t("billing.checkout.dueNow")}</dt>
            <dd className="tabular-nums">{sar(money.amount)}</dd>
            <dt className="text-fg-muted">{t("billing.checkout.vat")}</dt>
            <dd className="tabular-nums">{sar(money.vat)}</dd>
            <dt className="border-t border-border pt-2 font-bold">{t("billing.checkout.total")}</dt>
            <dd
              className="border-t border-border pt-2 font-bold tabular-nums"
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
  // Opened from /pricing (?plan=): the order summary opens once for that plan.
  useEffect(() => {
    if (!initialPlan || !catalog.data) return;
    const p = catalog.data.find(
      (x) => x.id === initialPlan && x.audience === audience && !x.contact_sales,
    );
    if (p && planChangeKind(sub, p, initialInterval ?? interval) !== "current") setChosen(p);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- opens once per ?plan= link
  }, [initialPlan, catalog.data, audience]);
  return (
    <Card className="flex flex-col gap-5" data-testid="billing-change">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <CardTitle>{t("billing.change.title")}</CardTitle>
          <p className="mt-1 text-sm text-fg-muted">{t("billing.change.body")}</p>
        </div>
        <div
          role="radiogroup"
          aria-label={t("web.pricing.interval.label")}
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
              {t(`web.pricing.interval.${i}`)}
            </button>
          ))}
        </div>
      </div>
      {catalog.isError ? (
        <ErrorState
          title={t("web.pricing.error")}
          onRetry={() => void catalog.refetch()}
          retryLabel={t("web.pricing.retry")}
        />
      ) : !catalog.data ? (
        <Skeleton className="h-40" />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {plans.map((p) => {
            const kind = planChangeKind(sub, p, interval);
            const current = kind === "current";
            const price = planPrice(p, interval);
            const over = org ? seatsOver(sub.entitlements.seats_used, p) : 0;
            return (
              <li
                key={p.id}
                className={cn(
                  "flex flex-col gap-3 rounded-lg border p-4",
                  current ? "border-green bg-green-bg" : "border-border",
                )}
                data-testid={`billing-plan-${p.id}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="font-bold text-fg">{lang === "ar" ? p.name_ar : p.name_en}</p>
                  {current && <Badge variant="green">{t("billing.change.currentTag")}</Badge>}
                </div>
                <p className="text-sm text-fg-muted tabular-nums">
                  {price === null
                    ? t("billing.custom")
                    : price === 0
                      ? t("billing.free")
                      : `${formatNumber(price)} ${interval === "year" ? t("billing.perYear") : t("billing.perMonth")}`}
                </p>
                <ul className="flex flex-col gap-1 text-xs text-fg-muted">
                  {planFeatureLines(p, t)
                    .slice(0, 4)
                    .map((l) => (
                      <li key={l} className="flex items-start gap-1.5">
                        <Check aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-green" />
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
                  <p className="mt-auto text-xs text-fg-muted">{t("web.pricing.contactNote")}</p>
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
    </Card>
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
                  <td className="px-2 py-2">{formatDate(e.created_at)}</td>
                  <td className="px-2 py-2">{t(`billing.history.kinds.${e.kind}`)}</td>
                  <td className="px-2 py-2 font-mono text-xs" dir="ltr">
                    {e.invoice_no ?? "—"}
                  </td>
                  <td className="px-2 py-2 tabular-nums">{money(e.amount_sar)}</td>
                  <td className="px-2 py-2 tabular-nums">{money(e.vat_sar)}</td>
                  <td className="px-2 py-2 font-medium tabular-nums">{money(e.total_sar)}</td>
                  <td className="px-2 py-2">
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

export function BillingPage() {
  const { t } = useI18n();
  const picker = useOrgPicker();
  const search = useSearch({ strict: false }) as { plan?: string; interval?: string };
  const org = picker.mode === "organization" ? picker.orgId : null;
  const ready = !picker.orgs.isPending && !picker.personal.isPending;
  const q = useMySubscription(org, ready);
  return (
    <Page>
      <PageHeader
        title={t("billing.title")}
        description={org ? t("billing.descOrg") : t("billing.descPersonal")}
      />
      <p
        className="mb-6 flex items-start gap-2 rounded-md border border-amber/30 bg-amber-bg px-4 py-3 text-sm text-amber-text"
        data-testid="billing-simulated"
      >
        <FlaskConical aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        {t("billing.simulatedBanner")}
      </p>
      {!ready || q.isPending ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Skeleton className="h-48" />
          <Skeleton className="h-48" />
        </div>
      ) : q.isError ? (
        <ErrorState title={t("billing.errors.load")} onRetry={() => void q.refetch()} />
      ) : (
        <div className="flex flex-col gap-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <CurrentPlan sub={q.data} org={org} />
            <Usage sub={q.data} org={org} />
          </div>
          <Card className="flex flex-col gap-3">
            <CardTitle>{t("billing.includes")}</CardTitle>
            <IncludedFeatures sub={q.data} />
          </Card>
          <ChangePlan
            sub={q.data}
            org={org}
            initialPlan={search.plan}
            initialInterval={
              search.interval === "year"
                ? "year"
                : search.interval === "month"
                  ? "month"
                  : undefined
            }
          />
          {q.data.can_manage && <History org={org} />}
        </div>
      )}
    </Page>
  );
}

function IncludedFeatures({ sub }: { sub: MySubscription }) {
  const { t } = useI18n();
  const asPlan = {
    ...sub.plan,
    limits: sub.entitlements.limits,
    features: sub.entitlements.features,
    contact_sales: false,
    tagline_ar: null,
    tagline_en: null,
    sort: 0,
  } as Plan;
  const lines = planFeatureLines(asPlan, t);
  return (
    <ul className="grid gap-2 text-sm sm:grid-cols-2">
      {lines.map((l) => (
        <li key={l} className="flex items-start gap-2">
          <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-green" />
          {l}
        </li>
      ))}
    </ul>
  );
}
