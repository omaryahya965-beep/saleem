// ENTRY (owner redesign §6): the one-click demo, shown inside the dark entry panel of /login. Lazy-loaded by the login
// page (it carries the role list and the workspace picker), so the sign-in form paints first.
// Two experiences: individuals and content creators enter their own personal demo space in one click; companies pick
// one of the nine sandbox roles (four shown, five more on request) and enter in one click. Sessions come from the
// demo-login broker: no password ever reaches the browser.
// Test ids kept for the walkthrough / perf / QA scripts: demo-roles, demo-audience-individual, demo-open,
// demo-individual-panel, demo-org-panel, demo-enter-<persona>, demo-enter-individual, demo-advanced-toggle.
import {
  ArrowLeft,
  BadgeCheck,
  Building2,
  ChevronDown,
  Crown,
  Download,
  Eye,
  FileSearch,
  Gavel,
  Handshake,
  Megaphone,
  ScanSearch,
  ShieldCheck,
  Sparkles,
  UserRound,
  Wand2,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Spinner } from "@/components/ui";
import { useRouter } from "@tanstack/react-router";
import { dictionaryReadyFor, useI18n, type TKey } from "@/i18n";
import {
  ADVANCED_PERSONAS,
  ESSENTIAL_PERSONAS,
  INDIVIDUAL_DEMO,
  signInAsPersona,
  wakeSignIn,
  type DemoPersona,
} from "@/lib/api/auth";
import { enterDemoWorkspace } from "@/features/libraries/workspace";
import { loadAppFrame } from "@/components/layout/siteFrame";
import { cn } from "@/lib/utils";

const ICONS: Record<DemoPersona, ReactNode> = {
  admin: <Building2 />,
  creator: <Megaphone />,
  reviewer: <ScanSearch />,
  external_uploader: <Handshake />,
  owner: <Crown />,
  compliance_lead: <ShieldCheck />,
  legal: <Gavel />,
  external_reviewer: <BadgeCheck />,
  viewer: <Eye />,
};

type Audience = "organization" | "individual";
type Busy = DemoPersona | typeof INDIVIDUAL_DEMO | null;

export function DemoRolePicker({
  onSignedIn,
  initial,
}: {
  onSignedIn: (to?: string) => void;
  /** ?demo=… from «جرّب العرض»: "open" / "organization" open the company roles, "individual" the individual demo. */
  initial?: "open" | Audience;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [audience, setAudience] = useState<Audience>(
    initial === "open" || initial === "organization" ? "organization" : "individual",
  );
  const sectionRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    // Deep link on a phone: bring the demo into view (the panel sits above the sign-in form).
    if (initial && window.innerWidth < 1024)
      sectionRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [initial]);
  useEffect(wakeSignIn, []);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const enter = async (p: Exclude<Busy, null>) => {
    setBusy(p);
    setError(null);
    try {
      // The home screen's code arrives while the server prepares the session, not after it.
      void Promise.resolve(router.loadRouteChunk(router.routesByPath["/dashboard"]!)).catch(
        () => {},
      );
      void dictionaryReadyFor("/dashboard");
      void loadAppFrame();
      const home = await signInAsPersona(p);
      enterDemoWorkspace(p === INDIVIDUAL_DEMO, home);
      onSignedIn("/dashboard");
    } catch (e) {
      // Auth has its own limit per network (several visitors behind one Wi-Fi): the same message, not «try again».
      const code =
        (e as { code?: string }).code === "over_request_rate_limit"
          ? "rate_limited"
          : (e as Error).message;
      setError(
        t(
          (["rate_limited", "demo_disabled", "demo_not_seeded"].includes(code)
            ? `auth.demo.error.${code}`
            : "auth.demo.error.generic") as TKey,
        ),
      );
    } finally {
      setBusy(null);
    }
  };

  const roleButton = (p: DemoPersona) => (
    <li key={p}>
      <button
        type="button"
        onClick={() => void enter(p)}
        disabled={busy !== null}
        data-testid={`demo-enter-${p}`}
        className="group flex h-full w-full items-center gap-3 rounded-[16px] bg-white/[0.07] p-3 text-start text-cream ring-1 ring-white/10 transition-colors hover:bg-white/[0.12] hover:ring-gold/50 focus-visible:outline-2 focus-visible:outline-gold disabled:opacity-60"
      >
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-gold/15 text-gold [&_svg]:size-[18px]">
          {busy === p ? <Spinner className="size-4" /> : ICONS[p]}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold">{t(`org.roles.${p}` as TKey)}</span>
          <span className="mt-0.5 line-clamp-2 block text-xs leading-relaxed text-cream/65">
            {t(`rolesPage.desc.${p}` as TKey)}
          </span>
        </span>
        <ArrowLeft
          aria-hidden="true"
          className="size-4 shrink-0 text-cream/40 transition-transform group-hover:-translate-x-0.5 group-hover:text-gold ltr:rotate-180 ltr:group-hover:translate-x-0.5"
        />
      </button>
    </li>
  );

  const tab = (a: Audience, testId: string, icon: ReactNode, title: TKey, body: TKey) => {
    const on = audience === a;
    return (
      <button
        type="button"
        data-testid={testId}
        aria-pressed={on}
        onClick={() => setAudience(a)}
        className={cn(
          // The narrowest phones have no room for the icon beside the longer (English) names: it goes above.
          "flex items-start gap-3 rounded-[18px] p-3 text-start transition-colors focus-visible:outline-2 focus-visible:outline-gold max-[374px]:flex-col max-[374px]:gap-2 sm:p-3.5",
          on ? "bg-cream text-forest" : "text-cream hover:bg-white/[0.06]",
        )}
      >
        <span
          className={cn(
            "grid size-9 shrink-0 place-items-center rounded-full [&_svg]:size-[18px]",
            on ? "bg-forest text-gold" : "bg-white/10 text-gold",
          )}
        >
          {icon}
        </span>
        <span className="min-w-0">
          <span className="block text-sm leading-snug font-bold break-words">{t(title)}</span>
          <span
            className={cn(
              "mt-0.5 hidden text-xs leading-relaxed sm:block",
              on ? "text-forest/65" : "text-cream/60",
            )}
          >
            {t(body)}
          </span>
        </span>
      </button>
    );
  };

  return (
    <section
      ref={sectionRef}
      aria-labelledby="demo-roles-title"
      data-testid="demo-roles"
      className="flex scroll-mt-24 flex-col gap-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="demo-roles-title" className="text-lg font-bold text-cream">
          {t("billing.entry.demo.title")}
        </h2>
        <span className="rounded-full bg-gold/20 px-3 py-1 text-xs font-bold text-gold">
          {t("billing.entry.demo.badge")}
        </span>
      </div>

      <div
        className="grid grid-cols-2 gap-1 rounded-[22px] bg-white/[0.06] p-1 ring-1 ring-white/10"
        role="group"
        aria-label={t("auth.demo.audienceHint")}
      >
        {tab(
          "individual",
          "demo-audience-individual",
          <UserRound aria-hidden="true" />,
          "billing.entry.demo.individualTitle",
          "billing.entry.demo.individualBody",
        )}
        {tab(
          "organization",
          "demo-open",
          <Building2 aria-hidden="true" />,
          "billing.entry.demo.businessTitle",
          "billing.entry.demo.businessBody",
        )}
      </div>

      {error && (
        <p role="alert" className="rounded-[14px] bg-red-bg px-4 py-3 text-sm text-red">
          {error}
        </p>
      )}

      {audience === "individual" && (
        <div
          className="flex flex-col gap-5 rounded-[24px] bg-white/[0.06] p-5 ring-1 ring-white/10 sm:p-6"
          data-testid="demo-individual-panel"
        >
          <ul className="grid gap-3 sm:grid-cols-2">
            {(
              [
                [<Wand2 key="c" />, "auth.demo.individualCreate"],
                [<FileSearch key="k" />, "auth.demo.individualCheck"],
                [<Sparkles key="f" />, "auth.demo.individualFix"],
                [<Download key="d" />, "auth.demo.individualDownload"],
              ] as const
            ).map(([icon, key]) => (
              <li key={key} className="flex items-start gap-2.5 text-sm text-cream/85">
                <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-gold/15 text-gold [&_svg]:size-3.5">
                  {icon}
                </span>
                {t(key as TKey)}
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => void enter(INDIVIDUAL_DEMO)}
            disabled={busy !== null}
            data-testid="demo-enter-individual"
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-gold px-6 text-[15px] font-bold text-forest shadow-[0_12px_30px_-14px_rgb(201_168_106/0.9)] transition-colors hover:bg-[#d6b77c] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold disabled:opacity-60"
          >
            {busy === INDIVIDUAL_DEMO ? (
              <Spinner className="size-4" />
            ) : (
              <UserRound aria-hidden="true" className="size-4" />
            )}
            {t("billing.entry.demo.individualCta")}
          </button>
          <p className="text-xs leading-relaxed text-cream/55">{t("auth.demo.individualNote")}</p>
        </div>
      )}

      {audience === "organization" && (
        <div className="flex flex-col gap-3" data-testid="demo-org-panel">
          <p className="text-sm font-medium text-cream/75">{t("billing.entry.demo.rolesTitle")}</p>
          <ul className="grid gap-2 sm:grid-cols-2">{ESSENTIAL_PERSONAS.map(roleButton)}</ul>
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            aria-expanded={showAdvanced}
            data-testid="demo-advanced-toggle"
            className="flex items-center justify-between gap-3 rounded-[12px] px-1 py-1.5 text-start text-sm font-medium text-cream/80 hover:text-cream"
          >
            <span>{showAdvanced ? t("auth.demo.hideAdvanced") : t("auth.demo.showAdvanced")}</span>
            <ChevronDown
              aria-hidden="true"
              className={cn("size-4 shrink-0 transition-transform", showAdvanced && "rotate-180")}
            />
          </button>
          {showAdvanced && (
            <ul className="grid gap-2 sm:grid-cols-2">{ADVANCED_PERSONAS.map(roleButton)}</ul>
          )}
          <p className="text-xs leading-relaxed text-cream/55">{t("auth.demo.fictional")}</p>
        </div>
      )}
    </section>
  );
}
