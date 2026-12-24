// ENTRY (owner redesign §7–§8): public pricing. Every number comes from plan_catalog(); nothing is hardcoded here.
// Structure: who it is for (individual vs business switch) → plan cards with one obvious action each → a concise
// comparison of the real differences → Enterprise "by contract" → what every plan includes → questions → honest
// notes. Prices are SAR excluding 15% VAT; yearly = 10 × monthly.
// CTA routing is mandatory and lives in planModel.planCta (tested): free → the individual demo / sign-in entry;
// paid → plan-specific sign-up (signed out) or the plan's order summary on /billing (signed in); Enterprise → the
// contract path (#enterprise). Feature lines list only enforced differentiators (SALEEM_BUSINESS_MODEL.md §3).
import { Link, useSearch } from "@tanstack/react-router";
import {
  ArrowLeft,
  Building2,
  Check,
  FileCheck2,
  FileText,
  History,
  Minus,
  ShieldCheck,
  Sparkles,
  UserRound,
  Wallet,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { useI18n, type TKey } from "@/i18n";
import { useAuth } from "@/lib/api/auth";
import {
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
import {
  ALLOWANCE_KEYS,
  addedLines,
  planCta,
  planKind,
  recommendedOf,
  yearlySaving,
} from "./planModel";

const sar = (n: number, f: (n: number, o?: Intl.NumberFormatOptions) => string) =>
  f(n, { maximumFractionDigits: 2 });

function AudienceSwitch({
  value,
  onChange,
}: {
  value: PlanAudience;
  onChange: (a: PlanAudience) => void;
}) {
  const { t } = useI18n();
  return (
    <div
      role="tablist"
      aria-label={t("billing.plans.audience.label")}
      className="grid w-full max-w-xl grid-cols-2 gap-1 rounded-[22px] bg-white p-1.5 shadow-[0_18px_40px_-28px_rgb(7_33_26/0.45)] ring-1 ring-forest/10"
    >
      {(["individual", "business"] as const).map((a) => {
        const on = value === a;
        return (
          <button
            key={a}
            type="button"
            role="tab"
            aria-selected={on}
            data-testid={`pricing-tab-${a}`}
            onClick={() => onChange(a)}
            className={cn(
              "flex items-center gap-3 rounded-[17px] px-3 py-2.5 text-start transition-colors sm:px-4",
              on ? "bg-forest text-cream" : "text-forest hover:bg-forest/5",
            )}
          >
            <span
              className={cn(
                "grid size-9 shrink-0 place-items-center rounded-full [&_svg]:size-[18px]",
                on ? "bg-white/10 text-gold" : "bg-cream text-gold-deep",
              )}
            >
              {a === "individual" ? (
                <UserRound aria-hidden="true" />
              ) : (
                <Building2 aria-hidden="true" />
              )}
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-bold sm:text-[15px]">
                {t(`billing.plans.audience.${a}`)}
              </span>
              <span
                className={cn("hidden text-xs sm:block", on ? "text-cream/70" : "text-forest/65")}
              >
                {t(`billing.plans.audience.${a}Hint`)}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

function IntervalSwitch({
  value,
  onChange,
}: {
  value: PlanInterval;
  onChange: (i: PlanInterval) => void;
}) {
  const { t } = useI18n();
  return (
    <div
      role="radiogroup"
      aria-label={t("billing.plans.interval.label")}
      className="inline-flex items-center rounded-full bg-forest/[0.06] p-1"
    >
      {(["month", "year"] as const).map((i) => (
        <button
          key={i}
          type="button"
          role="radio"
          aria-checked={value === i}
          data-testid={`pricing-interval-${i}`}
          onClick={() => onChange(i)}
          className={cn(
            "inline-flex h-9 items-center gap-2 rounded-full px-4 text-sm font-medium transition-colors",
            value === i ? "bg-white text-forest shadow-sm" : "text-forest/70 hover:text-forest",
          )}
        >
          {t(`billing.plans.interval.${i}`)}
          {i === "year" && (
            <span className="rounded-full bg-gold/25 px-2 py-0.5 text-[11px] font-bold text-forest">
              {t("billing.plans.interval.save")}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

function PriceBlock({
  plan,
  interval,
  dark,
}: {
  plan: Plan;
  interval: PlanInterval;
  dark: boolean;
}) {
  const { t, formatNumber } = useI18n();
  const kind = planKind(plan);
  const price = planPrice(plan, interval);
  const muted = dark ? "text-cream/70" : "text-forest/65";
  const big = "tabular text-4xl leading-none font-bold";
  if (kind === "contract")
    return (
      <div className="flex flex-col justify-start gap-2">
        <p className={big} data-testid={`plan-price-${plan.id}`}>
          {t("billing.plans.contract")}
        </p>
        <p className={cn("text-[13px]", muted)}>{t("billing.plans.contractHint")}</p>
      </div>
    );
  if (kind === "free" || price === null || price === 0)
    return (
      <div className="flex flex-col justify-start gap-2">
        {/* The plan's name already says «free»: the price line states the amount. */}
        <p className="flex items-baseline gap-1.5" data-testid={`plan-price-${plan.id}`}>
          <span className={big}>{formatNumber(0)}</span>
          <span className={cn("text-sm font-medium", muted)}>{t("billing.plans.currency")}</span>
        </p>
        <p className={cn("text-[13px]", muted)}>{t("billing.plans.freeHint")}</p>
      </div>
    );
  const saving = yearlySaving(plan);
  return (
    <div className="flex flex-col justify-start gap-2">
      <p className="flex items-baseline gap-1.5" data-testid={`plan-price-${plan.id}`}>
        <span className={big}>{formatNumber(price)}</span>
        <span className={cn("text-sm font-medium", muted)}>
          {t("billing.plans.currency")} /{" "}
          {interval === "year" ? t("billing.plans.perYear") : t("billing.plans.perMonth")}
        </span>
      </p>
      <p className={cn("text-[13px]", muted)} data-testid={`plan-hint-${plan.id}`}>
        {interval === "year" && saving !== null
          ? t("billing.plans.yearHint", {
              month: formatNumber(Math.round(price / 12)),
              save: formatNumber(saving),
            })
          : t("billing.plans.exVat", { n: sar(withVat(price).total, formatNumber) })}
      </p>
      {interval === "year" && (
        <p className={cn("text-[13px]", muted)}>
          {t("billing.plans.exVat", { n: sar(withVat(price).total, formatNumber) })}
        </p>
      )}
    </div>
  );
}

/** The monthly allowances as a short check list (zero is shown, with a dash, never hidden). */
function Allowances({ plan, dark }: { plan: Plan; dark: boolean }) {
  const { t, formatNumber } = useI18n();
  const seats =
    plan.seats === null
      ? t("billing.plans.seats.custom")
      : plan.seats <= 1
        ? t("billing.plans.seats.one")
        : t("billing.plans.seats.n", { n: formatNumber(plan.seats) });
  return (
    <div className="flex flex-col gap-3">
      <p className={cn("text-[13px] font-bold", dark ? "text-gold" : "text-gold-ink")}>
        {t("billing.plans.allowance.title")}
      </p>
      <ul className="flex flex-col gap-2 text-sm">
        {ALLOWANCE_KEYS.map((k) => {
          const v = plan.limits[k];
          const none = v === 0 || v === undefined;
          return (
            <li
              key={k}
              className={cn(
                "flex items-start gap-2",
                none && (dark ? "text-cream/60" : "text-forest/65"),
              )}
            >
              {none ? (
                <Minus aria-hidden="true" className="mt-0.5 size-4 shrink-0 opacity-70" />
              ) : (
                <Check
                  aria-hidden="true"
                  className={cn("mt-0.5 size-4 shrink-0", dark ? "text-gold" : "text-green")}
                />
              )}
              <span>
                {v === null ? (
                  `${t(`billing.plans.allowance.${k}`)} · ${t("billing.plans.allowance.custom")}`
                ) : (
                  <>
                    <span className="tabular font-bold">
                      {formatNumber(typeof v === "number" ? v : 0)}
                    </span>{" "}
                    {t(`billing.plans.allowance.${k}`)}
                  </>
                )}
              </span>
            </li>
          );
        })}
        <li className="flex items-start gap-2 font-medium">
          <Check
            aria-hidden="true"
            className={cn("mt-0.5 size-4 shrink-0", dark ? "text-gold" : "text-green")}
          />
          {seats}
        </li>
      </ul>
    </div>
  );
}

/**
 * One plan. Six rows (head, price, action, allowances, features, demo link) that line up across the cards from md
 * up (CSS subgrid), so price, VAT, allowances and features sit at the same heights and compare across.
 */
export function PlanCard({
  plan,
  previous,
  interval,
  highlight,
}: {
  plan: Plan;
  previous?: Plan;
  interval: PlanInterval;
  highlight?: boolean;
}) {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const signedIn = Boolean(user);
  const name = lang === "ar" ? plan.name_ar : plan.name_en;
  const prevName = previous ? (lang === "ar" ? previous.name_ar : previous.name_en) : null;
  const tagline = lang === "ar" ? plan.tagline_ar : plan.tagline_en;
  const action = planCta(plan, interval, signedIn);
  const added = addedLines(plan, previous, t);
  const dark = Boolean(highlight);
  const label =
    action.kind === "contract"
      ? t("billing.plans.cta.contract")
      : action.kind === "free"
        ? signedIn
          ? t("billing.plans.cta.freeSignedIn")
          : t("billing.plans.cta.free")
        : signedIn
          ? t("billing.plans.cta.switchTo", { plan: name })
          : t("billing.plans.cta.subscribe", { plan: name });
  const scrollToContract = () =>
    requestAnimationFrame(() =>
      document.getElementById("enterprise")?.scrollIntoView({ behavior: "smooth", block: "start" }),
    );
  const rule = dark ? "border-cream/15" : "border-forest/10";
  return (
    <article
      data-testid={`plan-${plan.id}`}
      data-cta-kind={action.kind}
      className={cn(
        "flex flex-col gap-6 rounded-lg p-6 sm:p-7 md:row-span-6 md:grid md:grid-rows-subgrid md:gap-y-6",
        dark
          ? "order-first bg-forest text-cream ring-1 ring-gold/60 md:order-none"
          : "bg-white text-forest ring-1 ring-forest/10",
      )}
    >
      <header className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-[28px] leading-snug font-bold ltr:font-sans">{name}</h3>
          {highlight && (
            <span className="inline-flex items-center gap-1 rounded-full bg-gold px-3 py-1 text-[13px] font-bold text-forest">
              <Sparkles aria-hidden="true" className="size-3.5" />
              {t("billing.plans.recommended")}
            </span>
          )}
        </div>
        {tagline && (
          <p className={cn("text-sm leading-relaxed", dark ? "text-cream/75" : "text-forest/70")}>
            {tagline}
          </p>
        )}
      </header>
      <PriceBlock plan={plan} interval={interval} dark={dark} />
      <div className="flex flex-col gap-2">
        <Link
          to={action.to}
          search={action.search as never}
          hash={action.hash}
          onClick={action.kind === "contract" ? scrollToContract : undefined}
          data-testid={`plan-cta-${plan.id}`}
          // One filled action per row of cards (QA W4-D2): the recommended plan's; the others are outlined.
          className={cta(
            dark ? "gold" : "outline",
            "w-full justify-center md:px-3 md:text-sm lg:px-6 lg:text-[15px]",
          )}
        >
          {label}
        </Link>
        <p className={cn("text-center text-[13px]", dark ? "text-cream/65" : "text-forest/65")}>
          {t(`billing.plans.ctaNote.${action.kind}`)}
        </p>
      </div>
      <div className={cn("border-t pt-6", rule)}>
        <Allowances plan={plan} dark={dark} />
      </div>
      <div className={cn("flex flex-col gap-2.5 border-t pt-6", rule)}>
        <p className={cn("text-sm font-bold", dark ? "text-cream" : "text-forest")}>
          {prevName ? t("billing.plans.plus", { plan: prevName }) : t("billing.plans.includes")}
        </p>
        <ul className="flex flex-col gap-2 text-sm">
          {(added.length ? added : [t("billing.plans.moreVolume")]).map((l) => (
            <li key={l} className="flex items-start gap-2">
              <Check
                aria-hidden="true"
                className={cn("mt-0.5 size-4 shrink-0", dark ? "text-gold" : "text-green")}
              />
              {l}
            </li>
          ))}
        </ul>
      </div>
      <div className="flex items-end justify-center">
        {!signedIn && action.kind === "paid" && (
          <Link
            to="/login"
            search={{ demo: plan.audience === "business" ? "organization" : "individual" } as never}
            data-testid={`plan-demo-${plan.id}`}
            className={cn(
              "inline-flex min-h-11 items-center text-sm font-medium underline-offset-4 hover:underline",
              dark ? "text-cream/85" : "text-forest/75",
            )}
          >
            {plan.audience === "business"
              ? t("billing.plans.cta.demoBusiness")
              : t("billing.plans.cta.demoIndividual")}
          </Link>
        )}
      </div>
    </article>
  );
}

function usePlans(audience: PlanAudience) {
  const q = usePlanCatalog();
  return { q, plans: (q.data ?? []).filter((p) => p.audience === audience) };
}

export function PlanGrid({
  audience,
  interval,
}: {
  audience: PlanAudience;
  interval: PlanInterval;
}) {
  const { t } = useI18n();
  const { q, plans } = usePlans(audience);
  if (q.isError && !q.data)
    return (
      <div
        role="alert"
        className="flex flex-col items-start gap-3 rounded-lg bg-white p-6 ring-1 ring-forest/10"
      >
        <p className="text-forest">{t("billing.plans.error")}</p>
        <button type="button" onClick={() => void q.refetch()} className={cta("outline")}>
          {t("billing.plans.retry")}
        </button>
      </div>
    );
  if (q.isPending)
    return (
      <div className="grid gap-6 md:grid-cols-3" aria-busy="true">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className={cn(
              "rounded-lg bg-white ring-1 ring-forest/10",
              // Measured loaded heights (1440 / 375): no jump at the prerender hand-off (QA W4b1-D3).
              audience === "business" ? "h-[813px] md:h-[940px]" : "h-[725px] md:h-[760px]",
            )}
          />
        ))}
      </div>
    );
  const hi = recommendedOf(plans);
  return (
    <div
      className={cn(
        "grid gap-6 md:gap-x-5 md:gap-y-0 lg:gap-x-6",
        plans.length >= 3 ? "md:grid-cols-3" : "md:grid-cols-2",
      )}
      data-testid={`plans-${audience}`}
    >
      {plans.map((p, i) => (
        <PlanCard
          key={p.id}
          plan={p}
          previous={i > 0 ? plans[i - 1] : undefined}
          interval={interval}
          highlight={p.id === hi}
        />
      ))}
    </div>
  );
}

type Row =
  | { key: TKey; kind: "price" }
  | { key: TKey; kind: "seats" }
  | { key: TKey; kind: "limit"; cap: (typeof ALLOWANCE_KEYS)[number] }
  | { key: TKey; kind: "feature"; feature: string }
  | { key: TKey; kind: "partners" };

const INDIVIDUAL_ROWS: Row[] = [
  { key: "billing.plans.compare.rows.price", kind: "price" },
  { key: "billing.plans.compare.rows.analysis", kind: "limit", cap: "analysis" },
  { key: "billing.plans.compare.rows.correction", kind: "limit", cap: "correction" },
  { key: "billing.plans.compare.rows.script", kind: "limit", cap: "script" },
  { key: "billing.plans.compare.rows.ask", kind: "limit", cap: "ask" },
];
const BUSINESS_ROWS: Row[] = [
  { key: "billing.plans.compare.rows.price", kind: "price" },
  { key: "billing.plans.compare.rows.seats", kind: "seats" },
  { key: "billing.plans.compare.rows.analysis", kind: "limit", cap: "analysis" },
  { key: "billing.plans.compare.rows.correction", kind: "limit", cap: "correction" },
  { key: "billing.plans.compare.rows.ask", kind: "limit", cap: "ask" },
  { key: "billing.plans.compare.rows.partner_links", kind: "partners" },
  { key: "billing.plans.compare.rows.api", kind: "feature", feature: "api" },
  { key: "billing.plans.compare.rows.analytics", kind: "feature", feature: "analytics" },
  { key: "billing.plans.compare.rows.contract", kind: "feature", feature: "sla" },
];

function Compare({ audience, interval }: { audience: PlanAudience; interval: PlanInterval }) {
  const { t, lang, formatNumber } = useI18n();
  const { plans } = usePlans(audience);
  if (!plans.length) return null;
  const rows = audience === "business" ? BUSINESS_ROWS : INDIVIDUAL_ROWS;
  const yes = (
    <Check
      aria-label={t("billing.plans.compare.included")}
      className="mx-auto size-[18px] text-green"
    />
  );
  const no = (
    <Minus
      aria-label={t("billing.plans.compare.notIncluded")}
      className="mx-auto size-[18px] text-forest/30"
    />
  );
  const cell = (p: Plan, r: Row): ReactNode => {
    switch (r.kind) {
      case "price": {
        const k = planKind(p);
        if (k === "contract") return t("billing.plans.contract");
        const v = planPrice(p, interval);
        return !v ? t("billing.plans.free") : `${formatNumber(v)} ${t("billing.plans.currency")}`;
      }
      case "seats":
        return p.seats === null ? t("billing.plans.allowance.custom") : formatNumber(p.seats);
      case "limit": {
        const v = p.limits[r.cap];
        return v === null ? t("billing.plans.allowance.custom") : formatNumber(v ?? 0);
      }
      case "partners": {
        const v = p.features["partner_links"];
        return v === null
          ? t("billing.plans.compare.unlimited")
          : typeof v === "number" && v > 0
            ? formatNumber(v)
            : no;
      }
      case "feature":
        return p.features[r.feature] === true ? yes : no;
    }
  };
  return (
    <section
      aria-labelledby="pricing-compare"
      className="flex flex-col gap-4"
      data-testid="pricing-compare"
    >
      <div className="flex flex-col gap-1">
        <h2
          id="pricing-compare"
          className="font-display text-2xl font-bold text-forest ltr:font-sans"
        >
          {t("billing.plans.compare.title")}
        </h2>
        <p className="text-sm text-forest/65">{t("billing.plans.compare.body")}</p>
      </div>
      <div
        // Scrolls sideways on phones: reachable with the keyboard too.
        tabIndex={0}
        role="region"
        aria-label={t("billing.plans.compare.title")}
        className="overflow-x-auto rounded-[24px] bg-white ring-1 ring-forest/10"
      >
        <table className="w-full min-w-[560px] text-sm text-forest">
          <thead>
            <tr className="border-b border-forest/10">
              <th scope="col" className="px-5 py-4 text-start font-medium text-forest/65">
                {t("billing.plans.compare.feature")}
              </th>
              {plans.map((p) => (
                <th key={p.id} scope="col" className="px-4 py-4 text-center font-bold">
                  {lang === "ar" ? p.name_ar : p.name_en}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className="border-b border-forest/[0.06] last:border-0">
                <th scope="row" className="px-5 py-3 text-start font-normal text-forest/75">
                  {t(r.key)}
                </th>
                {plans.map((p) => (
                  <td key={p.id} className="px-4 py-3 text-center font-medium tabular-nums">
                    {cell(p, r)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function EnterprisePanel({ interval }: { interval: PlanInterval }) {
  const { t } = useI18n();
  const { user } = useAuth();
  // "Start with Business" is a paid path like the Business card (never the free flow).
  const business = planCta(
    { id: "business", audience: "business", contact_sales: false, price_monthly_sar: 1 },
    interval,
    Boolean(user),
  );
  return (
    <section
      id="enterprise"
      aria-labelledby="pricing-enterprise"
      data-testid="pricing-enterprise"
      className="scroll-mt-24 overflow-hidden rounded-[28px] bg-forest text-cream"
    >
      <div className="grid gap-8 p-7 sm:p-10 lg:grid-cols-[1.1fr_1fr] lg:gap-12">
        <div className="flex flex-col gap-4">
          <Eyebrow inverse>{t("billing.plans.enterprise.eyebrow")}</Eyebrow>
          <h2 id="pricing-enterprise" className="font-display text-3xl font-bold ltr:font-sans">
            {t("billing.plans.enterprise.title")}
          </h2>
          <p className="text-cream/75">{t("billing.plans.enterprise.body")}</p>
          <div className="mt-2 flex flex-wrap gap-3">
            <Link
              to="/login"
              search={{ demo: "organization" } as never}
              className={cta("gold")}
              data-testid="enterprise-demo"
            >
              {t("billing.plans.enterprise.demo")}
            </Link>
            <Link
              to={business.to}
              search={business.search as never}
              className={cta("ghostLight")}
              data-testid="enterprise-business"
            >
              {t("billing.plans.enterprise.business")}
            </Link>
          </div>
        </div>
        <div className="flex flex-col gap-4">
          <ol className="flex flex-col gap-3">
            {(["one", "two", "three"] as const).map((k, i) => (
              <li key={k} className="flex items-start gap-3 rounded-2xl bg-white/[0.06] p-4">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-gold text-sm font-bold text-forest">
                  {i + 1}
                </span>
                <span className="pt-1 text-sm">{t(`billing.plans.enterprise.steps.${k}`)}</span>
              </li>
            ))}
          </ol>
          <p className="text-xs leading-relaxed text-cream/60">
            {t("billing.plans.enterprise.note")}
          </p>
        </div>
      </div>
    </section>
  );
}

const BASELINE = [
  ["checks", <FileCheck2 key="c" />],
  ["reports", <ShieldCheck key="r" />],
  ["history", <History key="h" />],
  ["export", <FileText key="e" />],
  ["noOverage", <Wallet key="w" />],
] as const;

function Baseline() {
  const { t } = useI18n();
  return (
    <section
      aria-labelledby="pricing-baseline"
      className="flex flex-col gap-4"
      data-testid="pricing-baseline"
    >
      <h2
        id="pricing-baseline"
        className="font-display text-2xl font-bold text-forest ltr:font-sans"
      >
        {t("billing.pricing.baselineTitle")}
      </h2>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {BASELINE.map(([k, icon]) => (
          <li
            key={k}
            className="flex flex-col gap-3 rounded-[20px] bg-white p-5 text-sm text-forest ring-1 ring-forest/10"
          >
            <span className="grid size-9 place-items-center rounded-full bg-cream text-gold-deep [&_svg]:size-[18px]">
              {icon}
            </span>
            {t(`billing.pricing.baseline.${k}`)}
          </li>
        ))}
      </ul>
    </section>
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
      <h2 id="pricing-faq" className="font-display text-2xl font-bold text-forest ltr:font-sans">
        {t("billing.pricing.faqTitle")}
      </h2>
      <div className="grid gap-3 md:grid-cols-2">
        {FAQ.map((k) => (
          <details key={k} className="group rounded-2xl bg-white p-5 ring-1 ring-forest/10">
            <summary className="cursor-pointer font-medium text-forest marker:text-forest/40">
              {t(`billing.pricing.faq.${k}Q`)}
            </summary>
            <p className="mt-2 text-sm leading-relaxed text-forest/75">
              {t(`billing.pricing.faq.${k}A`)}
            </p>
          </details>
        ))}
      </div>
    </section>
  );
}

export function PricingPage() {
  const { t } = useI18n();
  const search = useSearch({ strict: false }) as { audience?: string };
  const [audience, setAudience] = useState<PlanAudience>(
    search.audience === "business" ? "business" : "individual",
  );
  useEffect(() => {
    if (search.audience === "business" || search.audience === "individual")
      setAudience(search.audience);
  }, [search.audience]);
  const [interval, setBillingInterval] = useState<PlanInterval>("month");
  const catalog = usePlanCatalog();
  // Opened as /pricing?audience=business#enterprise (the Enterprise CTA): scroll once the plans are there.
  useEffect(() => {
    if (catalog.data && typeof window !== "undefined" && window.location.hash === "#enterprise")
      document.getElementById("enterprise")?.scrollIntoView({ block: "start" });
  }, [catalog.data]);
  const other: PlanAudience = audience === "individual" ? "business" : "individual";
  return (
    <div className="bg-cream">
      <Container className="flex flex-col gap-14 py-14 sm:py-20">
        <header className="mx-auto flex max-w-2xl flex-col items-center gap-4 text-center">
          <Eyebrow>{t("billing.plans.eyebrow")}</Eyebrow>
          <h1 className="font-display text-4xl leading-tight font-bold text-forest sm:text-5xl ltr:font-sans">
            {t("billing.plans.title")}
          </h1>
          <p className="text-lg text-forest/70">{t("billing.plans.body")}</p>
        </header>
        <div className="-mt-4 flex flex-col items-center gap-4">
          <AudienceSwitch value={audience} onChange={setAudience} />
          <IntervalSwitch value={interval} onChange={setBillingInterval} />
        </div>
        <div role="tabpanel" className="flex flex-col gap-5">
          <PlanGrid audience={audience} interval={interval} />
          <div className="flex flex-col items-center gap-2 text-center text-sm text-forest/65">
            {audience === "business" && <p>{t("billing.pricing.seatsNote")}</p>}
            <button
              type="button"
              onClick={() => setAudience(other)}
              data-testid="pricing-cross"
              className="inline-flex min-h-6 items-center gap-1.5 font-medium text-forest underline-offset-4 hover:underline"
            >
              {t(`billing.plans.cross.${audience}`)}
              <ArrowLeft aria-hidden="true" className="size-4 ltr:rotate-180" />
            </button>
          </div>
        </div>
        <Compare audience={audience} interval={interval} />
        {audience === "business" && <EnterprisePanel interval={interval} />}
        <Baseline />
        <PricingFaq />
        <ul
          className="flex flex-col items-center gap-x-6 gap-y-1.5 border-t border-forest/10 pt-6 text-center text-xs text-forest/65 sm:flex-row sm:justify-center"
          data-testid="pricing-notes"
        >
          <li>{t("billing.plans.notes.vat")}</li>
          <li data-testid="pricing-simulated">{t("billing.plans.notes.simulated")}</li>
          <li>{t("billing.plans.notes.proposed")}</li>
        </ul>
      </Container>
    </div>
  );
}
