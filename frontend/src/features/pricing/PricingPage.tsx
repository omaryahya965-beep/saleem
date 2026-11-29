// D238: public pricing (C4). Every number comes from plan_catalog(); nothing is hardcoded here. Prices are SAR excluding
// 15% VAT; yearly = 10 × monthly. Checkout itself is the in-app simulated checkout (/billing): this page only explains
// the plans and starts sign-up, the demo, or (signed in) the account's plan page.
// Final polish (BE, entitlement audit): a plan card lists only what differs between plans AND is enforced or really
// available; what every plan has is listed once («every plan includes»). No priority-processing claim (no such lane
// exists); SLA and dedicated rule packs are marked as contract items. See SALEEM_BUSINESS_MODEL.md §3.
import { Link, useSearch } from "@tanstack/react-router";
import { Check } from "lucide-react";
import { useState } from "react";
import { useI18n, type TKey } from "@/i18n";
import { useAuth } from "@/lib/api/auth";
import {
  monthlyEquivalent,
  planPrice,
  usePlanCatalog,
  withVat,
  type Plan,
  type PlanAudience,
  type PlanInterval,
} from "@/lib/api/billing";
import { Container, Eyebrow } from "@/features/public/ui";
import { cta } from "@/features/public/cta";
import { cn } from "@/lib/utils";

const LIMIT_KEYS = ["analysis", "correction", "script", "ask"] as const;
// Plan differentiators that are enforced or really available (audit: SALEEM_BUSINESS_MODEL.md §3). History, version
// comparison and export are on every plan (BASELINE); there is no priority lane, so it is never listed.
const WEB_FEATURES = ["review_workflow", "company_rules"] as const;
const BILLING_FEATURES = ["risk_acceptance", "audit_export", "api", "analytics"] as const;
const CONTRACT_FEATURES = ["dedicated_rule_packs", "sla"] as const;
const BASELINE = ["checks", "reports", "history", "export", "noOverage"] as const;

/** Human feature lines of a plan, from its entitlements (C4 `plans.features`). */
export function planFeatureLines(
  plan: Plan,
  t: (k: TKey, p?: Record<string, string | number>) => string,
): string[] {
  const f = plan.features;
  const lines: string[] = [];
  if (f["fix"] === "limited") lines.push(t("web.pricing.features.fixLimited"));
  else if (f["fix"] === true) lines.push(t("web.pricing.features.fix"));
  if (f["studio"] === "limited") lines.push(t("web.pricing.features.studioLimited"));
  else if (f["studio"] === true) lines.push(t("web.pricing.features.studio"));
  for (const k of WEB_FEATURES) if (f[k] === true) lines.push(t(`web.pricing.features.${k}`));
  for (const k of BILLING_FEATURES)
    if (f[k] === true) lines.push(t(`billing.pricing.features.${k}`));
  if (plan.audience === "business" && "partner_links" in f) {
    const n = f["partner_links"];
    lines.push(
      typeof n === "number"
        ? t("web.pricing.features.partnerLinks", { n })
        : t("web.pricing.features.partnerLinksUnlimited"),
    );
  }
  for (const k of CONTRACT_FEATURES)
    if (f[k] === true) lines.push(t(`billing.pricing.agreement.${k}`));
  return lines;
}

export function PlanCard({
  plan,
  interval,
  highlight,
}: {
  plan: Plan;
  interval: PlanInterval;
  highlight?: boolean;
}) {
  const { t, lang, formatNumber } = useI18n();
  const { user } = useAuth();
  const price = planPrice(plan, interval);
  const name = lang === "ar" ? plan.name_ar : plan.name_en;
  const tagline = lang === "ar" ? plan.tagline_ar : plan.tagline_en;
  const limit = (k: (typeof LIMIT_KEYS)[number]) => {
    const v = plan.limits[k];
    if (v === null) return k === "analysis" ? t("web.pricing.limits.analysisCustom") : null;
    return typeof v === "number" && v > 0
      ? t(`web.pricing.limits.${k}`, { n: formatNumber(v) })
      : null;
  };
  const seats =
    plan.seats === null
      ? t("web.pricing.seatsCustom")
      : plan.seats <= 1
        ? t("web.pricing.seatsOne")
        : t("web.pricing.seats", { n: formatNumber(plan.seats) });
  const lines = [
    seats,
    ...LIMIT_KEYS.map(limit).filter((x): x is string => Boolean(x)),
    ...planFeatureLines(plan, t),
  ];

  // Where the button leads: signed in → the account's plan page (simulated checkout); otherwise sign-up with the plan
  // pre-selected (business plans start a team trial), or the company demo for plans by agreement.
  let action: { to: string; search?: Record<string, string>; label: string };
  if (plan.contact_sales)
    action = {
      to: "/login",
      search: { demo: "organization" },
      label: t("web.pricing.cta.contact"),
    };
  else if (user)
    action = {
      to: "/billing",
      search: { plan: plan.id, interval },
      label: t("web.pricing.cta.choose", { plan: name }),
    };
  else if (price === 0)
    action = { to: "/signup", search: { plan: plan.id }, label: t("web.pricing.cta.start") };
  else if (plan.audience === "business")
    action = {
      to: "/signup",
      search: { plan: plan.id, intent: "business" },
      label: t("web.pricing.cta.trial"),
    };
  else
    action = {
      to: "/signup",
      search: { plan: plan.id },
      label: t("web.pricing.cta.choose", { plan: name }),
    };

  return (
    <article
      data-testid={`plan-${plan.id}`}
      className={cn(
        "relative flex flex-col gap-6 rounded-[24px] p-7",
        highlight
          ? "bg-forest text-cream ring-2 ring-gold"
          : "bg-white text-forest ring-1 ring-forest/10",
      )}
    >
      {highlight && (
        <span className="absolute -top-3 start-7 rounded-full bg-gold px-3 py-1 text-xs font-bold text-forest">
          {t("web.pricing.popular")}
        </span>
      )}
      <div className="flex flex-col gap-1">
        <h3 className="font-display text-2xl font-bold ltr:font-sans">{name}</h3>
        {tagline && (
          <p className={cn("text-sm", highlight ? "text-cream/75" : "text-forest/70")}>{tagline}</p>
        )}
      </div>
      <p className="flex items-baseline gap-2" data-testid={`plan-price-${plan.id}`}>
        {price === null ? (
          <span className="text-3xl font-bold">{t("web.pricing.custom")}</span>
        ) : price === 0 ? (
          <span className="text-4xl font-bold">{t("web.pricing.free")}</span>
        ) : (
          <>
            <span className="text-4xl font-bold tabular-nums">{formatNumber(price)}</span>
            <span className={cn("text-sm", highlight ? "text-cream/70" : "text-forest/60")}>
              {interval === "year" ? t("web.pricing.perYear") : t("web.pricing.perMonth")}
            </span>
          </>
        )}
      </p>
      {price !== null && price > 0 && (
        <p
          className={cn("-mt-4 text-xs", highlight ? "text-cream/70" : "text-forest/60")}
          data-testid={`plan-hint-${plan.id}`}
        >
          {interval === "year" &&
            `${t("billing.pricing.perMonthEquiv", { n: formatNumber(monthlyEquivalent(plan, interval) ?? 0) })} · `}
          {t("billing.pricing.inclVat", {
            n: formatNumber(withVat(price).total, { maximumFractionDigits: 2 }),
          })}
        </p>
      )}
      <ul className="flex flex-col gap-2.5 text-sm">
        {lines.map((l) => (
          <li key={l} className="flex items-start gap-2">
            <Check
              aria-hidden="true"
              className={cn("mt-0.5 size-4 shrink-0", highlight ? "text-gold" : "text-green")}
            />
            {l}
          </li>
        ))}
      </ul>
      <div className="mt-auto flex flex-col gap-2">
        <Link
          to={action.to}
          search={action.search as never}
          className={cta(highlight ? "gold" : "forest", "w-full justify-center")}
        >
          {action.label}
        </Link>
        {!user && !plan.contact_sales && (
          <Link
            to="/login"
            search={{ demo: plan.audience === "business" ? "organization" : "individual" }}
            className={cn(
              "text-center text-sm font-medium underline-offset-4 hover:underline",
              highlight ? "text-cream/80" : "text-forest/70",
            )}
          >
            {t("web.pricing.cta.demo")}
          </Link>
        )}
      </div>
    </article>
  );
}

/** The highlighted plan of each audience: the first paid self-service plan. */
const highlightOf = (plans: Plan[]) =>
  plans.find((p) => !p.contact_sales && (p.price_monthly_sar ?? 0) > 0)?.id;

export function PlanGrid({
  audience,
  interval,
}: {
  audience: PlanAudience;
  interval: PlanInterval;
}) {
  const { t } = useI18n();
  const q = usePlanCatalog();
  if (q.isError)
    return (
      <div
        role="alert"
        className="flex flex-col items-start gap-3 rounded-2xl bg-white p-6 ring-1 ring-forest/10"
      >
        <p className="text-forest">{t("web.pricing.error")}</p>
        <button type="button" onClick={() => void q.refetch()} className={cta("outline")}>
          {t("web.pricing.retry")}
        </button>
      </div>
    );
  if (q.isPending)
    return (
      <div className="grid gap-6 md:grid-cols-3" aria-busy="true">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="h-96 animate-pulse rounded-[24px] bg-white ring-1 ring-forest/10"
          />
        ))}
      </div>
    );
  const plans = q.data.filter((p) => p.audience === audience);
  const hi = highlightOf(plans);
  return (
    <div
      className={cn("grid gap-6", plans.length >= 3 ? "md:grid-cols-3" : "md:grid-cols-2")}
      data-testid={`plans-${audience}`}
    >
      {plans.map((p) => (
        <PlanCard key={p.id} plan={p} interval={interval} highlight={p.id === hi} />
      ))}
    </div>
  );
}

export function PricingPage() {
  const { t } = useI18n();
  const search = useSearch({ strict: false }) as { audience?: string };
  const [audience, setAudience] = useState<PlanAudience>(
    search.audience === "business" ? "business" : "individual",
  );
  const [interval, setBillingInterval] = useState<PlanInterval>("month");
  const seg = (on: boolean) =>
    cn(
      "inline-flex h-10 items-center rounded-full px-4 text-sm font-medium transition-colors",
      on ? "bg-forest text-cream" : "text-forest/75 hover:text-forest",
    );
  return (
    <div className="bg-cream">
      <Container className="flex flex-col gap-10 py-16 sm:py-20">
        <div className="flex max-w-3xl flex-col gap-4">
          <Eyebrow>{t("web.pricing.eyebrow")}</Eyebrow>
          <h1 className="font-display text-4xl font-bold text-forest sm:text-5xl ltr:font-sans">
            {t("web.pricing.title")}
          </h1>
          <p className="text-lg text-forest/75">{t("web.pricing.body")}</p>
        </div>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div
            role="tablist"
            aria-label={t("web.pricing.tabs.label")}
            className="inline-flex w-fit rounded-full bg-white p-1 ring-1 ring-forest/10"
          >
            {(["individual", "business"] as const).map((a) => (
              <button
                key={a}
                type="button"
                role="tab"
                aria-selected={audience === a}
                data-testid={`pricing-tab-${a}`}
                onClick={() => setAudience(a)}
                className={seg(audience === a)}
              >
                {t(`web.pricing.tabs.${a}`)}
              </button>
            ))}
          </div>
          <div
            role="radiogroup"
            aria-label={t("web.pricing.interval.label")}
            className="inline-flex w-fit items-center rounded-full bg-white p-1 ring-1 ring-forest/10"
          >
            {(["month", "year"] as const).map((i) => (
              <button
                key={i}
                type="button"
                role="radio"
                aria-checked={interval === i}
                onClick={() => setBillingInterval(i)}
                className={seg(interval === i)}
              >
                {t(`web.pricing.interval.${i}`)}
                {i === "year" && (
                  <span className="ms-2 rounded-full bg-gold/30 px-2 py-0.5 text-xs text-forest">
                    {t("web.pricing.interval.save")}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
        <div role="tabpanel" className="flex flex-col gap-3">
          <PlanGrid audience={audience} interval={interval} />
          {audience === "business" && (
            <p className="text-sm text-forest/70">{t("billing.pricing.seatsNote")}</p>
          )}
        </div>
        <section
          aria-labelledby="pricing-baseline"
          className="flex flex-col gap-4 rounded-[24px] bg-white p-7 ring-1 ring-forest/10"
          data-testid="pricing-baseline"
        >
          <h2
            id="pricing-baseline"
            className="font-display text-xl font-bold text-forest ltr:font-sans"
          >
            {t("billing.pricing.baselineTitle")}
          </h2>
          <ul className="grid gap-2.5 text-sm text-forest sm:grid-cols-2">
            {BASELINE.map((k) => (
              <li key={k} className="flex items-start gap-2">
                <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-green" />
                {t(`billing.pricing.baseline.${k}`)}
              </li>
            ))}
          </ul>
        </section>
        <div className="grid gap-6 rounded-[24px] bg-white p-7 ring-1 ring-forest/10 md:grid-cols-2">
          <div className="flex flex-col gap-2">
            <h2 className="font-display text-xl font-bold text-forest ltr:font-sans">
              {t("web.pricing.compareTitle")}
            </h2>
            <p className="text-forest/75">{t("web.pricing.compareBody")}</p>
          </div>
          <ul className="flex flex-col gap-2 text-sm text-forest/75">
            <li>{t("web.pricing.vat")}</li>
            <li>{t("web.pricing.contactNote")}</li>
            <li data-testid="pricing-simulated">{t("web.pricing.simulated")}</li>
          </ul>
        </div>
        <PricingFaq />
      </Container>
    </div>
  );
}

const FAQ = ["check", "limit", "seats", "trial", "change", "prices"] as const;

/** Plain answers to what buyers ask before choosing (all statements match the server's behaviour). */
function PricingFaq() {
  const { t } = useI18n();
  return (
    <section
      aria-labelledby="pricing-faq"
      className="flex flex-col gap-4"
      data-testid="pricing-faq"
    >
      <h2 id="pricing-faq" className="font-display text-xl font-bold text-forest ltr:font-sans">
        {t("billing.pricing.faqTitle")}
      </h2>
      <div className="grid gap-3 md:grid-cols-2">
        {FAQ.map((k) => (
          <details key={k} className="group rounded-2xl bg-white p-5 ring-1 ring-forest/10">
            <summary className="cursor-pointer font-medium text-forest marker:text-forest/40">
              {t(`billing.pricing.faq.${k}Q`)}
            </summary>
            <p className="mt-2 text-sm text-forest/75">{t(`billing.pricing.faq.${k}A`)}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
