// D238 / ENTRY redesign: public pricing renders plan_catalog() data only (no hardcoded prices), toggles yearly prices, states VAT and the
// simulated payment, routes each plan to the right next step, and shows an honest error state.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/i18n";

const rpc = vi.fn();
vi.mock("@/lib/supabase", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));
vi.mock("@/lib/api/auth", () => ({ useAuth: () => ({ user: null, session: null, ready: true }) }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({
    children,
    to,
    search,
    hash: _hash,
    onClick: _onClick,
    ...rest
  }: {
    children: unknown;
    to: string;
    search?: Record<string, string>;
    hash?: string;
    onClick?: unknown;
  } & Record<string, unknown>) => (
    <a {...rest} href={`${to}${search ? `?${new URLSearchParams(search)}` : ""}`}>
      {children as never}
    </a>
  ),
  useSearch: () => ({}),
}));

const { PricingPage } = await import("@/features/pricing/PricingPage");

const PLANS = [
  {
    id: "free",
    audience: "individual",
    name_ar: "مجاني",
    name_en: "Free",
    price_monthly_sar: 0,
    price_yearly_sar: 0,
    seats: 1,
    limits: { analysis: 5, ask: 20 },
    features: { fix: "limited", studio: "limited" },
    contact_sales: false,
    sort: 1,
  },
  {
    id: "creator",
    audience: "individual",
    name_ar: "صانع محتوى",
    name_en: "Creator",
    price_monthly_sar: "59",
    price_yearly_sar: "590",
    seats: 1,
    limits: { analysis: 60 },
    features: { fix: true, studio: true, full_history: true },
    contact_sales: false,
    sort: 2,
  },
  {
    id: "team",
    audience: "business",
    name_ar: "فريق",
    name_en: "Team",
    price_monthly_sar: 799,
    price_yearly_sar: 7990,
    seats: 5,
    limits: { analysis: 300 },
    features: { review_workflow: true, partner_links: 2 },
    contact_sales: false,
    sort: 4,
  },
  {
    id: "enterprise",
    audience: "business",
    name_ar: "مؤسسات",
    name_en: "Enterprise",
    price_monthly_sar: null,
    price_yearly_sar: null,
    seats: null,
    limits: { analysis: null },
    features: { sla: true, partner_links: null },
    contact_sales: true,
    sort: 6,
  },
];

const view = () =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <I18nProvider initialLang="ar">
        <PricingPage />
      </I18nProvider>
    </QueryClientProvider>,
  );

describe("public pricing", () => {
  beforeEach(() => rpc.mockReset());

  it("renders the catalogue, toggles yearly prices, and states VAT and the simulated payment", async () => {
    rpc.mockResolvedValue({ data: PLANS, error: null });
    view();
    await waitFor(() => expect(screen.getByTestId("plan-creator")).toBeTruthy());
    expect(rpc).toHaveBeenCalledWith("plan_catalog");
    expect(screen.getByTestId("plan-price-creator").textContent).toContain("59");
    expect(screen.queryByTestId("plan-team")).toBeNull(); // business plans are on the other tab
    expect(screen.getByTestId("plan-cta-creator").getAttribute("href")).toBe(
      "/signup?plan=creator&interval=month",
    );
    expect(screen.getByTestId("plan-cta-free").getAttribute("href")).toBe("/login?demo=individual");
    fireEvent.click(screen.getByRole("radio", { name: /سنوي/ }));
    expect(screen.getByTestId("plan-price-creator").textContent).toContain("590");
    expect(screen.getByTestId("plan-cta-creator").getAttribute("href")).toBe(
      "/signup?plan=creator&interval=year",
    );
    fireEvent.click(screen.getByTestId("pricing-tab-business"));
    expect(screen.getByTestId("plan-cta-team").getAttribute("href")).toBe(
      "/signup?plan=team&interval=year&intent=business",
    );
    expect(screen.getByTestId("plan-cta-enterprise").getAttribute("href")).toBe(
      "/pricing?audience=business",
    );
    expect(screen.getByTestId("pricing-enterprise")).toBeTruthy();
    expect(screen.getByTestId("pricing-simulated").textContent).toMatch(/محاكاة/);
    expect(document.body.textContent).toMatch(/15٪/);
  });

  it("shows an honest error with retry when the catalogue cannot be read (no hardcoded prices)", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "network" } });
    view();
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy(), { timeout: 5000 }); // one retry first
    expect(screen.queryByTestId("plan-creator")).toBeNull();
  });
});
