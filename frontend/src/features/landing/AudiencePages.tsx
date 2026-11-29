// D238: the two audience pages of the public website. The home page stays short; the depth lives here, reusing the
// existing product sections (real Nada Cream frames and data, availability labels, nothing invented).
import { Link } from "@tanstack/react-router";
import { CheckCircle2 } from "lucide-react";
import { useI18n } from "@/i18n";
import { useAuth } from "@/lib/api/auth";
import type { PlanInterval } from "@/lib/api/billing";
import { Container, Eyebrow, SectionHeading } from "@/features/public/ui";
import { cta } from "@/features/public/cta";
import { PlanGrid } from "@/features/pricing/PricingPage";
import {
  BeforeAfter,
  Capabilities,
  Collaboration,
  FinalCta,
  Journeys,
  Lifecycle,
} from "./sections";

function Hero({ kind }: { kind: "individuals" | "business" }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const demo = kind === "business" ? "organization" : "individual";
  const points =
    kind === "business"
      ? (["roles", "review", "policies", "audit"] as const)
      : (["disclosure", "license", "claims", "ai"] as const);
  return (
    <section aria-labelledby={`${kind}-title`} className="bg-forest-glow text-cream">
      <Container className="grid gap-10 py-16 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-center lg:py-24">
        <div className="flex flex-col gap-6">
          <Eyebrow inverse>{t(`web.${kind}.eyebrow`)}</Eyebrow>
          <h1
            id={`${kind}-title`}
            className="font-display text-4xl leading-tight font-bold text-balance sm:text-5xl ltr:font-sans"
          >
            {t(`web.${kind}.title`)}
          </h1>
          <p className="max-w-xl text-lg text-cream/80">{t(`web.${kind}.body`)}</p>
          <div className="flex flex-wrap gap-3">
            {user ? (
              <Link to="/dashboard" className={cta("gold")}>
                {t("web.nav.dashboard")}
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  search={{ demo }}
                  className={cta("gold")}
                  data-testid={`${kind}-demo`}
                >
                  {t(`web.${kind}.ctaDemo`)}
                </Link>
                <Link
                  to="/signup"
                  search={kind === "business" ? { intent: "business" } : {}}
                  className={cta("ghostLight")}
                >
                  {t(`web.${kind}.ctaSignup`)}
                </Link>
              </>
            )}
          </div>
        </div>
        <div className="rounded-[24px] bg-cream/5 p-7 ring-1 ring-cream/15">
          <h2 className="mb-4 font-bold text-gold">{t(`web.${kind}.pointsTitle`)}</h2>
          <ul className="flex flex-col gap-3">
            {points.map((p) => (
              <li key={p} className="flex items-start gap-3 text-cream/85">
                <CheckCircle2 aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-mint" />
                {t(`web.${kind}.points.${p}` as never)}
              </li>
            ))}
          </ul>
        </div>
      </Container>
    </section>
  );
}

function Plans({ audience }: { audience: "individual" | "business" }) {
  const { t } = useI18n();
  const interval: PlanInterval = "month";
  return (
    <section aria-labelledby={`plans-${audience}-title`} className="bg-cream py-20 sm:py-24">
      <Container className="flex flex-col gap-10">
        <SectionHeading
          id={`plans-${audience}-title`}
          eyebrow={t("web.pricing.eyebrow")}
          title={t("web.pricingTeaser.title")}
        />
        <PlanGrid audience={audience} interval={interval} />
        <p className="text-sm text-forest/60">
          {t("web.pricing.vat")}{" "}
          <Link
            to="/pricing"
            search={{ audience } as never}
            className="font-medium text-forest underline underline-offset-4"
          >
            {t("web.pricingTeaser.cta")}
          </Link>
        </p>
      </Container>
    </section>
  );
}

export function IndividualsPage() {
  const { user } = useAuth();
  return (
    <div className="flex flex-col">
      <Hero kind="individuals" />
      <Journeys startTo={user ? "/new" : "/signup"} />
      <BeforeAfter />
      <Plans audience="individual" />
      <FinalCta startTo={user ? "/new" : "/signup"} signedIn={Boolean(user)} />
    </div>
  );
}

export function BusinessPage() {
  const { user } = useAuth();
  return (
    <div className="flex flex-col">
      <Hero kind="business" />
      <Lifecycle />
      <Capabilities />
      <Collaboration />
      <Plans audience="business" />
      <FinalCta startTo={user ? "/new" : "/signup"} signedIn={Boolean(user)} />
    </div>
  );
}
