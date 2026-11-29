// D238: the home page's short answer to «how much does it cost» — the lowest paid price per audience from
// plan_catalog(), and a link to /pricing. Nothing is shown when the catalogue cannot be read (no hardcoded prices).
import { Link } from "@tanstack/react-router";
import { useI18n } from "@/i18n";
import { usePlanCatalog, type Plan, type PlanAudience } from "@/lib/api/billing";
import { Container, SectionHeading } from "@/features/public/ui";
import { cta } from "@/features/public/cta";

const lowestPaid = (plans: Plan[], audience: PlanAudience) =>
  plans
    .filter((p) => p.audience === audience && !p.contact_sales && (p.price_monthly_sar ?? 0) > 0)
    .map((p) => p.price_monthly_sar!)
    .sort((a, b) => a - b)[0];

export function PricingTeaser() {
  const { t, formatNumber } = useI18n();
  const q = usePlanCatalog();
  if (!q.data) return null;
  const individual = lowestPaid(q.data, "individual");
  const business = lowestPaid(q.data, "business");
  if (individual === undefined && business === undefined) return null;
  return (
    <section
      aria-labelledby="pricing-teaser-title"
      className="bg-paper py-20 sm:py-24"
      data-testid="home-pricing"
    >
      <Container className="grid gap-8 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:items-end">
        <SectionHeading
          id="pricing-teaser-title"
          eyebrow={t("web.pricingTeaser.eyebrow")}
          title={t("web.pricingTeaser.title")}
        />
        <div className="flex flex-col gap-4">
          <ul className="flex flex-col gap-2 text-forest/80">
            {individual !== undefined && (
              <li>{t("web.pricingTeaser.individual", { price: formatNumber(individual) })}</li>
            )}
            {business !== undefined && (
              <li>{t("web.pricingTeaser.business", { price: formatNumber(business) })}</li>
            )}
          </ul>
          <p className="text-sm text-forest/60">{t("web.pricing.vat")}</p>
          <Link to="/pricing" className={cta("forest", "w-fit")}>
            {t("web.pricingTeaser.cta")}
          </Link>
        </div>
      </Container>
    </section>
  );
}
