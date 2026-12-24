// ENTRY (owner redesign §6, §8): sign-in, sign-up and password pages, in the public identity (forest / gold / cream).
// /login: a dark entry panel with the one-click demo (individual, or a company role) beside the account column
// (sign in; create a personal or a company account). Opened from a paid plan (?plan=&interval=), the panel becomes
// that plan's summary and the next steps (account → workspace → order summary): signing in goes straight to the plan's
// order summary on /billing; signing up keeps the plan through /welcome. No MFA, CAPTCHA or verification friction.
// The demo picker is lazy-loaded so the form paints first. `?redirect=` is validated by the route (no //host).
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { ArrowLeft, Building2, Check, MailCheck, UserRound } from "lucide-react";
import { Suspense, lazy, useState, type FormEvent, type ReactNode } from "react";
import { Brand, Button, Field, Input, toast } from "@/components/ui";
import { useI18n, type TKey } from "@/i18n";
import {
  authErrorKey,
  sendPasswordReset,
  signIn,
  DEMO_LOGINS,
  signUp,
  updatePassword,
  type AccountIntent,
  type AuthErrorKey,
} from "@/lib/api/auth";
import { planPrice, usePlanCatalog, type Plan, type PlanInterval } from "@/lib/api/billing";
import { Eyebrow } from "@/features/public/ui";
import { cta } from "@/features/public/cta";
import { ALLOWANCE_KEYS, checkoutTarget, planKind } from "@/features/pricing/planModel";
import { loadAppFrame } from "@/components/layout/siteFrame";
import { cn } from "@/lib/utils";

const DemoRolePicker = lazy(() =>
  import("./DemoRolePicker").then((m) => ({ default: m.DemoRolePicker })),
);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const linkCls = "font-medium text-green underline-offset-4 hover:underline";

/** Two-column entry frame: the dark brand / demo / plan panel and the account column. */
function EntryFrame({ panel, children }: { panel: ReactNode; children: ReactNode }) {
  return (
    <div
      className="mx-auto w-full max-w-[1240px] px-4 py-6 sm:px-8 sm:py-12"
      data-testid="login-page"
    >
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:gap-6">
        <section className="relative isolate overflow-hidden rounded-[32px] bg-forest p-5 text-cream sm:p-9">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -end-24 -z-10 size-72 rounded-full bg-gold/15 blur-3xl"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-32 -start-16 -z-10 size-80 rounded-full bg-[#1f5a45]/50 blur-3xl"
          />
          {panel}
        </section>
        <div className="flex flex-col gap-5">{children}</div>
      </div>
    </div>
  );
}

function AccountCard({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "flex flex-col gap-5 rounded-[28px] bg-white p-6 ring-1 ring-forest/10 sm:p-8",
        className,
      )}
    >
      {children}
    </div>
  );
}

function FormError({ code }: { code: AuthErrorKey | null }) {
  const { t } = useI18n();
  if (!code) return null;
  return (
    <p
      role="alert"
      className="rounded-[14px] border border-red/25 bg-red-bg px-4 py-3 text-sm text-red"
    >
      {t(`auth.errors.${code}`)}
    </p>
  );
}

function PanelHeading({ title, body }: { title: string; body?: string }) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-3">
      <Brand inverse size="md" />
      <Eyebrow inverse>{t("billing.entry.eyebrow")}</Eyebrow>
      <h1 className="font-display text-[28px] leading-tight font-bold sm:text-4xl ltr:font-sans">
        {title}
      </h1>
      {body && <p className="max-w-xl text-cream/70">{body}</p>}
    </div>
  );
}

/** The paid plan chosen on /pricing, if `id` is a paid self-service plan of the catalogue. */
function usePaidPlan(id: string | undefined) {
  const q = usePlanCatalog(Boolean(id));
  const plan = id ? q.data?.find((p) => p.id === id) : undefined;
  return {
    pending: Boolean(id) && q.isPending,
    plan: plan && planKind(plan) === "paid" ? plan : undefined,
  };
}

/** Plan-specific entry (§8): what was chosen, its price, and the steps to the order summary. */
function PlanPanel({
  plan,
  interval,
  mode,
}: {
  plan: Plan;
  interval: PlanInterval;
  mode: "signin" | "signup";
}) {
  const { t, lang, formatNumber } = useI18n();
  const name = lang === "ar" ? plan.name_ar : plan.name_en;
  const tagline = lang === "ar" ? plan.tagline_ar : plan.tagline_en;
  const price = planPrice(plan, interval) ?? 0;
  const steps = ["account", "workspace", "summary"] as const;
  return (
    <div className="flex flex-col gap-7" data-testid="entry-plan">
      <PanelHeading
        title={t("billing.entry.plan.chosen", { plan: name })}
        body={
          mode === "signin"
            ? t("billing.entry.plan.bodySignIn")
            : t("billing.entry.plan.bodySignUp")
        }
      />
      <div className="flex flex-col gap-4 rounded-[24px] bg-white/[0.06] p-5 ring-1 ring-white/10 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <p className="text-xl font-bold">{name}</p>
          <p className="text-sm text-cream/80 tabular-nums" data-testid="entry-plan-price">
            {t("billing.entry.plan.price", {
              price: formatNumber(price),
              period:
                interval === "year" ? t("billing.plans.perYear") : t("billing.plans.perMonth"),
            })}
          </p>
        </div>
        {tagline && <p className="text-sm text-cream/65">{tagline}</p>}
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {ALLOWANCE_KEYS.map((k) => (
            <div key={k} className="flex flex-col">
              <dt className="order-2 text-xs text-cream/60">{t(`billing.plans.allowance.${k}`)}</dt>
              <dd className="order-1 text-lg font-bold tabular-nums">
                {formatNumber(Number(plan.limits[k] ?? 0))}
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <ol
        className="grid grid-cols-3 gap-2"
        aria-label={t("billing.entry.plan.chosen", { plan: name })}
      >
        {steps.map((s, i) => (
          <li
            key={s}
            aria-current={i === 0 ? "step" : undefined}
            className={cn(
              "flex flex-col gap-2 rounded-[16px] p-3 text-xs font-medium sm:text-sm",
              i === 0 ? "bg-gold text-forest" : "bg-white/[0.05] text-cream/70",
            )}
          >
            <span
              className={cn(
                "grid size-6 place-items-center rounded-full text-xs font-bold",
                i === 0 ? "bg-forest text-gold" : "bg-white/10",
              )}
            >
              {i + 1}
            </span>
            {t(`billing.entry.plan.steps.${s}`)}
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
        <Link
          to="/pricing"
          search={{ audience: plan.audience } as never}
          className="font-medium text-gold underline-offset-4 hover:underline"
        >
          {t("billing.entry.plan.change")}
        </Link>
        <Link
          to="/login"
          search={{ demo: plan.audience === "business" ? "organization" : "individual" } as never}
          className="text-cream/70 underline-offset-4 hover:text-cream hover:underline"
          data-testid="entry-plan-demo"
        >
          {t("billing.entry.plan.demoInstead")}
        </Link>
      </div>
    </div>
  );
}

function PanelSkeleton() {
  return (
    <div className="h-[420px] animate-pulse rounded-[24px] bg-white/[0.05]" aria-busy="true" />
  );
}

function BrandPoints() {
  const { t } = useI18n();
  return (
    <ul className="flex flex-col gap-3">
      {(["one", "two", "three"] as const).map((k) => (
        <li key={k} className="flex items-start gap-3 text-sm text-cream/85">
          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-gold/20 text-gold">
            <Check aria-hidden="true" className="size-3.5" />
          </span>
          {t(`billing.entry.brand.points.${k}`)}
        </li>
      ))}
    </ul>
  );
}

function SignInForm({ onDone }: { onDone: () => void }) {
  const { t } = useI18n();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErr, setFieldErr] = useState<{ email?: string; password?: string }>({});
  const [error, setError] = useState<AuthErrorKey | null>(null);
  const [busy, setBusy] = useState(false);
  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const fe = {
      email: EMAIL_RE.test(email) ? undefined : t("auth.errEmail"),
      password: password ? undefined : t("auth.errPassword"),
    };
    setFieldErr(fe);
    if (fe.email || fe.password) return;
    setBusy(true);
    setError(null);
    void loadAppFrame(); // arrives while the password is checked, so the app never starts with an empty screen
    try {
      await signIn(email.trim(), password);
      onDone();
    } catch (err) {
      setError(authErrorKey(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4" data-testid="signin-form">
      <FormError code={error} />
      <Field label={t("auth.email")} error={fieldErr.email}>
        <Input
          type="email"
          autoComplete="email"
          dir="ltr"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="rtl:text-end"
        />
      </Field>
      <Field label={t("auth.password")} error={fieldErr.password}>
        <Input
          type="password"
          autoComplete="current-password"
          dir="ltr"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="rtl:text-end"
        />
      </Field>
      <Link to="/forgot-password" className={cn(linkCls, "-mt-1 self-start text-sm")}>
        {t("auth.forgot")}
      </Link>
      <Button type="submit" block loading={busy}>
        {t("auth.signIn")}
      </Button>
    </form>
  );
}

/** Create-account choices: personal (creators) or company (teams). */
function CreateAccountTiles() {
  const { t } = useI18n();
  const tile = (intent: "personal" | "business", icon: ReactNode, title: TKey, body: TKey) => (
    <Link
      to="/signup"
      search={{ intent } as never}
      data-testid={`entry-create-${intent}`}
      className="group flex items-center gap-3 rounded-[18px] p-3.5 ring-1 ring-forest/10 transition-colors hover:bg-cream hover:ring-forest/25"
    >
      <span
        className={cn(
          "grid size-10 shrink-0 place-items-center rounded-full [&_svg]:size-[18px]",
          intent === "personal" ? "bg-amber-bg text-gold-deep" : "bg-green-bg text-green",
        )}
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold text-forest">{t(title)}</span>
        <span className="block text-xs text-forest/65">{t(body)}</span>
      </span>
      <ArrowLeft
        aria-hidden="true"
        className="size-4 text-forest/40 group-hover:text-forest ltr:rotate-180"
      />
    </Link>
  );
  return (
    <AccountCard className="gap-4">
      <h2 className="text-lg font-bold text-forest">{t("billing.entry.create.title")}</h2>
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
        {tile(
          "personal",
          <UserRound aria-hidden="true" />,
          "billing.entry.create.personal",
          "billing.entry.create.personalBody",
        )}
        {tile(
          "business",
          <Building2 aria-hidden="true" />,
          "billing.entry.create.business",
          "billing.entry.create.businessBody",
        )}
      </div>
    </AccountCard>
  );
}

export function LoginPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { redirect, demo, plan: planId, interval } = useSearch({ from: "/_app/login" });
  const paid = usePaidPlan(planId);
  const target = checkoutTarget(planId, interval);

  const afterSignIn = () => {
    if (redirect) void navigate({ to: redirect });
    else if (target) void navigate(target);
    else void navigate({ to: "/dashboard" });
  };
  const afterDemo = (to?: string) => void navigate({ to: to ?? "/dashboard" });

  const panel = paid.plan ? (
    <PlanPanel plan={paid.plan} interval={interval ?? "month"} mode="signin" />
  ) : paid.pending ? (
    <PanelSkeleton />
  ) : (
    <div className="flex flex-col gap-7">
      <PanelHeading title={t("billing.entry.title")} body={t("billing.entry.body")} />
      {DEMO_LOGINS ? (
        <Suspense fallback={<PanelSkeleton />}>
          <DemoRolePicker onSignedIn={afterDemo} initial={demo} />
        </Suspense>
      ) : (
        <BrandPoints />
      )}
    </div>
  );

  return (
    <EntryFrame panel={panel}>
      <AccountCard>
        <div>
          <h2 className="text-xl font-bold text-forest">{t("billing.entry.signIn.title")}</h2>
          <p className="mt-1 text-sm text-forest/65">{t("billing.entry.signIn.body")}</p>
        </div>
        <SignInForm onDone={afterSignIn} />
      </AccountCard>
      {paid.plan ? (
        <Link
          to="/signup"
          search={
            {
              plan: paid.plan.id,
              interval: interval ?? "month",
              ...(paid.plan.audience === "business" ? { intent: "business" } : {}),
            } as never
          }
          className={cta("outline", "w-full justify-center bg-white")}
          data-testid="entry-plan-signup"
        >
          {t("billing.entry.plan.noAccount")}
        </Link>
      ) : (
        <CreateAccountTiles />
      )}
    </EntryFrame>
  );
}

export function SignupPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const search = useSearch({ from: "/_app/signup" });
  const paid = usePaidPlan(search.plan);
  const interval: PlanInterval = search.interval ?? "month";
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErr, setFieldErr] = useState<{ name?: string; email?: string; password?: string }>(
    {},
  );
  const [error, setError] = useState<AuthErrorKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [chosenIntent, setIntent] = useState<AccountIntent>(
    search.intent === "business" ? "organization" : "personal",
  );
  // A paid plan fixes the account type (individual plans → personal, business plans → company).
  const intent: AccountIntent = paid.plan
    ? paid.plan.audience === "business"
      ? "organization"
      : "personal"
    : chosenIntent;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const fe = {
      name: name.trim() ? undefined : t("auth.errName"),
      email: EMAIL_RE.test(email) ? undefined : t("auth.errEmail"),
      password: password.length >= 8 ? undefined : t("auth.errPassword"),
    };
    setFieldErr(fe);
    if (fe.name || fe.email || fe.password) return;
    setBusy(true);
    setError(null);
    try {
      const { needsConfirmation } = await signUp(
        email.trim(),
        password,
        name.trim(),
        intent,
        search.plan,
      );
      if (needsConfirmation) setSentTo(email.trim());
      else
        void navigate({
          to: "/welcome",
          search: (paid.plan ? { plan: paid.plan.id, interval } : {}) as never,
        });
    } catch (err) {
      setError(authErrorKey(err));
    } finally {
      setBusy(false);
    }
  };

  if (sentTo) {
    return (
      <AuthLayout title={t("auth.checkEmailTitle")}>
        <p className="flex items-start gap-3 text-forest">
          <MailCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-green" />
          {t("auth.checkEmailBody", { email: sentTo })}
        </p>
        <Button asChild variant="secondary">
          <Link to="/login" search={(paid.plan ? { plan: paid.plan.id, interval } : {}) as never}>
            {t("auth.backToSignIn")}
          </Link>
        </Button>
      </AuthLayout>
    );
  }

  const panel = paid.plan ? (
    <PlanPanel plan={paid.plan} interval={interval} mode="signup" />
  ) : paid.pending ? (
    <PanelSkeleton />
  ) : (
    <div className="flex flex-col gap-7">
      <PanelHeading title={t("billing.entry.brand.title")} body={t("billing.entry.brand.body")} />
      <BrandPoints />
      {DEMO_LOGINS && (
        <Link to="/login" search={{ demo: "open" } as never} className={cta("ghostLight", "w-fit")}>
          {t("billing.entry.demo.title")}
        </Link>
      )}
    </div>
  );

  return (
    <EntryFrame panel={panel}>
      <AccountCard>
        <div>
          <h2 className="text-xl font-bold text-forest">{t("billing.entry.signUpTitle")}</h2>
          <p className="mt-1 text-sm text-forest/65">{t("billing.entry.signUpBody")}</p>
        </div>
        <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
          <FormError code={error} />
          {!paid.plan && (
            <fieldset className="flex flex-col gap-2" data-testid="signup-intent">
              <legend className="mb-2 text-sm font-medium text-forest">
                {t("auth.intent.label")}
              </legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {(["personal", "organization"] as const).map((k) => (
                  <label
                    key={k}
                    className={cn(
                      "flex cursor-pointer items-start gap-3 rounded-[16px] p-3 text-start ring-1 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-green",
                      intent === k
                        ? "bg-cream ring-2 ring-forest"
                        : "ring-forest/15 hover:ring-forest/30",
                    )}
                  >
                    <input
                      type="radio"
                      name="intent"
                      value={k}
                      checked={intent === k}
                      onChange={() => setIntent(k)}
                      className="sr-only"
                      data-testid={`signup-intent-${k}`}
                    />
                    <span
                      className={cn(
                        "grid size-9 shrink-0 place-items-center rounded-full [&_svg]:size-4",
                        k === "personal" ? "bg-amber-bg text-gold-deep" : "bg-green-bg text-green",
                      )}
                    >
                      {k === "personal" ? (
                        <UserRound aria-hidden="true" />
                      ) : (
                        <Building2 aria-hidden="true" />
                      )}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-bold text-forest">
                        {t(`auth.intent.${k}` as TKey)}
                      </span>
                      <span className="block text-xs leading-relaxed text-forest/65">
                        {t(`auth.intent.${k}Body` as TKey)}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <Field label={t("auth.displayName")} error={fieldErr.name}>
            <Input
              autoComplete="name"
              dir="auto"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field label={t("auth.email")} error={fieldErr.email}>
            <Input
              type="email"
              autoComplete="email"
              dir="ltr"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="rtl:text-end"
            />
          </Field>
          <Field label={t("auth.password")} hint={t("auth.passwordHint")} error={fieldErr.password}>
            <Input
              type="password"
              autoComplete="new-password"
              dir="ltr"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="rtl:text-end"
            />
          </Field>
          <Button type="submit" block loading={busy} data-testid="signup-submit">
            {t("auth.signUp")}
          </Button>
        </form>
        <p className="text-center text-sm text-forest/65">
          {paid.plan ? (
            <Link
              to="/login"
              search={{ plan: paid.plan.id, interval } as never}
              className={linkCls}
              data-testid="entry-plan-signin"
            >
              {t("billing.entry.plan.haveAccount")}
            </Link>
          ) : (
            <>
              {t("auth.haveAccount")}{" "}
              <Link to="/login" className={linkCls}>
                {t("auth.signInLink")}
              </Link>
            </>
          )}
        </p>
      </AccountCard>
    </EntryFrame>
  );
}

/** Single-card layout for the password pages and the e-mail confirmation note. */
function AuthLayout({
  title,
  body,
  children,
  footer,
}: {
  title: string;
  body?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-5 px-4 py-10 sm:py-16">
      <AccountCard>
        <div className="flex flex-col items-start gap-4">
          <Brand size="lg" />
          <div>
            <h1 className="font-display text-2xl font-bold text-forest ltr:font-sans">{title}</h1>
            {body && <p className="mt-1 text-forest/65">{body}</p>}
          </div>
        </div>
        {children}
      </AccountCard>
      {footer && <p className="text-center text-sm text-forest/65">{footer}</p>}
    </div>
  );
}

export function ForgotPasswordPage() {
  const { t } = useI18n();
  const [email, setEmail] = useState("");
  const [err, setErr] = useState<string | undefined>();
  const [error, setError] = useState<AuthErrorKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!EMAIL_RE.test(email)) return setErr(t("auth.errEmail"));
    setErr(undefined);
    setBusy(true);
    setError(null);
    try {
      await sendPasswordReset(email.trim());
      setSent(true);
    } catch (e2) {
      setError(authErrorKey(e2));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      title={t("auth.forgotTitle")}
      body={sent ? undefined : t("auth.forgotBody")}
      footer={
        <Link to="/login" className={linkCls}>
          {t("auth.backToSignIn")}
        </Link>
      }
    >
      {sent ? (
        <p role="status" className="flex items-start gap-3 text-forest">
          <MailCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-green" />
          {t("auth.linkSent")}
        </p>
      ) : (
        <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
          <FormError code={error} />
          <Field label={t("auth.email")} error={err}>
            <Input
              type="email"
              autoComplete="email"
              dir="ltr"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="rtl:text-end"
            />
          </Field>
          <Button type="submit" block loading={busy}>
            {t("auth.sendLink")}
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}

export function ResetPasswordPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | undefined>();
  const [error, setError] = useState<AuthErrorKey | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < 8) return setErr(t("auth.errPassword"));
    setErr(undefined);
    setBusy(true);
    try {
      await updatePassword(password);
      toast.success(t("auth.passwordUpdated"));
      void navigate({ to: "/dashboard" });
    } catch (e2) {
      setError(authErrorKey(e2));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout title={t("auth.resetTitle")}>
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        <FormError code={error} />
        <Field label={t("auth.newPassword")} hint={t("auth.passwordHint")} error={err}>
          <Input
            type="password"
            autoComplete="new-password"
            dir="ltr"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="rtl:text-end"
          />
        </Field>
        <Button type="submit" block loading={busy}>
          {t("auth.updatePassword")}
        </Button>
      </form>
    </AuthLayout>
  );
}
