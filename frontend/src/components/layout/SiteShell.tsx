import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  Home,
  LogIn,
  LogOut,
  Menu,
  Scale,
  Settings,
  ShieldCheck,
  FileSearch,
} from "lucide-react";
import {
  Suspense,
  createContext,
  lazy,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  AppShell,
  Brand,
  Button,
  EmptyState,
  LanguageToggle,
  Page,
  type NavItem,
} from "@/components/ui";
import { useI18n, type TKey } from "@/i18n";
import { signOut, useAuth } from "@/lib/api/auth";
import { useIsAdmin } from "@/lib/api/roles";
import { useOrgSettings } from "@/lib/api/promotions";
import { useOrgPicker } from "@/features/libraries/orgPicker";
import { AppSidebar, NAV_ICONS, NavDrawer, isActive } from "./AppSidebar";
import { PageTitleContext } from "./pageMeta";
import { useQueueBadge } from "./useQueueBadge";
import { DemoBanner } from "./DemoBanner";
import { WorkspaceSwitcher } from "./WorkspaceSwitcher";
import { PublicLayout } from "@/features/public/PublicChrome";
import {
  buildNav,
  pageForPath,
  primaryMobile,
  sectionFor,
  type NavGroup,
  type NavInput,
} from "./navModel";
import { pageAllowed } from "./routeGuard";
import { ShieldOff } from "lucide-react";
const NotificationsBell = lazy(() =>
  import("./Notifications").then((m) => ({ default: m.NotificationsBell })),
);

const ActionBarContext = createContext<HTMLElement | null>(null);

/**
 * Renders `children` in the shell's sticky mobile action bar (above the bottom nav), via a portal.
 * Also leaves a spacer so page content isn't hidden behind the bar.
 */
export function MobileActionBar({ children }: { children: ReactNode }) {
  const slot = useContext(ActionBarContext);
  return (
    <>
      <div aria-hidden="true" className="h-20 md:hidden" />
      {slot && createPortal(children, slot)}
    </>
  );
}

const itemClass =
  "flex h-11 items-center gap-2.5 rounded-sm px-3 text-sm outline-none data-[highlighted]:bg-sunken [&_svg]:size-4";

type Picker = ReturnType<typeof useOrgPicker>;

/**
 * The workspace switcher lives in the sidebar on desktop and in the top bar on a phone; only one is mounted so its
 * test id and menu stay unique.
 */
function useIsDesktop() {
  const query = "(min-width: 768px)";
  const [desktop, setDesktop] = useState(() =>
    typeof window === "undefined" ? true : window.matchMedia(query).matches,
  );
  useEffect(() => {
    const m = window.matchMedia(query);
    const on = () => setDesktop(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return desktop;
}

/** Account menu: who you are, personal settings, terms and sign out (the workspace switcher is in the header). */
function AccountMenu({ picker }: { picker: Picker }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  if (!user) {
    return (
      <Link
        to="/login"
        className="hidden h-11 items-center rounded-full bg-green px-5 text-sm font-medium text-white hover:bg-green-hover sm:inline-flex"
      >
        {t("nav.signIn")}
      </Link>
    );
  }
  const name = user.user_metadata?.["display_name"] as string | undefined;
  const initial = name?.[0] ?? user.email?.[0] ?? "?";
  const orgs = picker.orgs.data ?? [];
  const active = orgs.find((o) => o.id === picker.orgId);
  const personal = picker.personal.data;
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        aria-label={t("nav.account")}
        data-testid="account-menu"
        className="grid size-11 place-items-center rounded-full hover:bg-line/60"
      >
        <span className="grid size-9 place-items-center rounded-full bg-ink text-sm font-bold text-paper uppercase">
          {initial}
        </span>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={6}
          data-testid="account-menu-content"
          className="z-50 min-w-64 rounded-md border border-border bg-surface p-1.5 shadow-overlay animate-[fade-in_150ms_ease-out]"
        >
          <div className="px-3 py-2">
            {name && <p className="text-sm font-medium text-fg">{name}</p>}
            <p dir="ltr" className="truncate text-xs text-fg-muted rtl:text-end">
              {user.email}
            </p>
            {/* Partners cannot read the organisation row: show their role even without its name. */}
            {picker.mode === "personal" && personal && (
              <p className="mt-1 text-xs text-fg-muted" data-testid="workspace-label">
                {t("workspace.personal")}
                {personal.is_demo ? ` · ${t("workspace.demo")}` : ""}
              </p>
            )}
            {(active || picker.role) && (
              <p className="mt-1 text-xs text-fg-muted">
                {[active?.name, picker.role && t(`org.roles.${picker.role}` as TKey)]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            )}
          </div>
          <DropdownMenu.Separator className="my-1 h-px bg-border" />
          <DropdownMenu.Item asChild>
            <Link to="/settings" className={itemClass}>
              <Settings aria-hidden="true" />
              {t("appNav.personalSettings")}
            </Link>
          </DropdownMenu.Item>
          <DropdownMenu.Item asChild>
            <Link to="/legal/$doc" params={{ doc: "privacy" }} className={itemClass}>
              <Scale aria-hidden="true" />
              {t("nav.legal")}
            </Link>
          </DropdownMenu.Item>
          <DropdownMenu.Separator className="my-1 h-px bg-border" />
          <DropdownMenu.Item
            onSelect={async () => {
              await signOut();
              qc.clear();
              void navigate({ to: "/" });
            }}
            className="flex h-11 cursor-pointer items-center gap-2.5 rounded-sm px-3 text-sm text-red outline-none data-[highlighted]:bg-red-bg [&_svg]:size-4"
          >
            <LogOut aria-hidden="true" className="flip-rtl" />
            {t("nav.signOut")}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/** Navigation groups for the signed-in user: active organisation role + its feature flags + platform admin. */
function useAppNav(picker: Picker): { groups: NavGroup[]; input: NavInput } {
  const { user } = useAuth();
  const platformAdmin = useIsAdmin(user?.id).data === true;
  const settings = useOrgSettings(picker.orgId || null);
  const features = (settings.data?.features ?? {}) as Record<string, unknown>;
  const flags = Object.fromEntries(Object.entries(features).map(([k, v]) => [k, v === true]));
  const input: NavInput = { role: picker.role, orgId: picker.orgId || null, flags, platformAdmin };
  // Until memberships load, the role is unknown: show nothing rather than the personal-account menu.
  if (
    picker.orgs.isPending ||
    picker.mine.isPending ||
    picker.personal.isPending ||
    (picker.orgId && settings.isPending)
  )
    return { groups: [], input };
  return { groups: buildNav(input), input };
}

/**
 * The desktop top bar's start: on a page deeper than its nav entry (an ad, a result, a team member…), a back link to
 * that entry, which also works from a deep link; otherwise the section's name.
 */
function TopStart({ groups, pathname }: { groups: NavGroup[]; pathname: string }) {
  const { t } = useI18n();
  const section = sectionFor(groups, pathname);
  if (!section) return null;
  const name = t((section.entry.labelKey ?? `appNav.item.${section.entry.key}`) as TKey);
  if (!section.nested)
    return (
      <span className="truncate text-sm font-semibold text-fg-muted" data-testid="shell-section">
        {name}
      </span>
    );
  return (
    <Link
      to={section.entry.to}
      data-testid="shell-back"
      className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface ps-2.5 pe-3.5 text-sm font-medium text-fg outline-none hover:bg-sunken focus-visible:ring-2 focus-visible:ring-green"
    >
      <ArrowRight aria-hidden="true" className="size-4 ltr:rotate-180" />
      {t("work.shell.back", { section: name })}
    </Link>
  );
}

/** Shown instead of a page the current role has no use for (never reached from the sidebar). */
function NotForRole() {
  const { t } = useI18n();
  return (
    <Page narrow>
      <EmptyState
        icon={<ShieldOff aria-hidden="true" />}
        title={t("access.notForRoleTitle")}
        body={t("access.notForRoleBody")}
        action={
          <Button asChild>
            <Link to="/dashboard">{t("access.home")}</Link>
          </Button>
        }
      />
    </Page>
  );
}

/** Site chrome: signed-in app (sidebar + slim account menu) or the marketing nav when signed out. */
export function SiteShell({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const { user, ready } = useAuth();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const isDesktop = useIsDesktop();
  const picker = useOrgPicker();
  // A different signed-in user (e.g. switching demo roles) must never see the previous user's cached data or role.
  const qcShell = useQueryClient();
  const lastUser = useRef(user?.id);
  useEffect(() => {
    if (lastUser.current && lastUser.current !== user?.id) qcShell.clear();
    lastUser.current = user?.id;
  }, [user?.id, qcShell]);
  const { groups, input: navInput } = useAppNav(picker);
  const personalShell = picker.mode === "personal";
  const tone = personalShell ? "light" : "dark";
  const queueBadge = useQueueBadge(picker.orgId || null, picker.role, user?.id ?? null);
  const badges = queueBadge.data ? { queue: queueBadge.data } : undefined;
  // Browser tab title: a page's own (usePageTitle), else the active nav entry, else the brand.
  const [pageTitle, setPageTitle] = useState<string | null>(null);
  const section = sectionFor(groups, pathname);
  const sectionName = section
    ? t((section.entry.labelKey ?? `appNav.item.${section.entry.key}`) as TKey)
    : null;
  useEffect(() => {
    if (!user) return;
    const name = pageTitle ?? sectionName;
    document.title = name ? t("work.shell.pageTitle", { page: name }) : t("brand.name");
  }, [pageTitle, sectionName, user, t]);
  // D211: a signed-in user with neither an organisation nor a personal workspace chooses how to use SALEEM first
  // (personal use, or an organisation). Invitation, partner, share and public pages are never redirected.
  const goTo = useNavigate();
  const needsOnboarding =
    ready &&
    Boolean(user) &&
    !picker.orgs.isPending &&
    !picker.mine.isPending &&
    picker.personal.isSuccess &&
    picker.mode === "personal" &&
    !picker.personal.data;
  useEffect(() => {
    const app = ["/dashboard", "/promotions", "/new", "/studio", "/checks", "/ask", "/archive"];
    if (needsOnboarding && app.some((p) => pathname === p || pathname.startsWith(`${p}/`)))
      void goTo({ to: "/welcome" });
  }, [needsOnboarding, pathname, goTo]);
  // Route guard: a page outside the role's navigation is not rendered, even by typed URL (the server still filters
  // every query). Decided only once the navigation is known (memberships loaded), so nothing flashes.
  const page = pageForPath(pathname);
  // D207: an external partner creates advertisements only through a partner link, but must be able to upload the
  // file and later versions of its OWN advertisement (/new?promotion=…). The server still checks ownership and state.
  const addingVersion = useRouterState({
    select: (s) => typeof (s.location.search as Record<string, unknown>)["promotion"] === "string",
  });
  const partnerVersion = page === "new" && addingVersion && picker.role === "external_uploader";
  const blocked = Boolean(
    page &&
    !partnerVersion &&
    groups.length &&
    // R17: also allows a page canSeePage permits whose path sits under a nav item (the personal /archive).
    !pageAllowed(page, pathname, groups, navInput),
  );
  const signedIn = ready && Boolean(user);

  const link =
    (to: string) => (p: { className: string; children: ReactNode; "aria-current"?: "page" }) => (
      <Link to={to} className={p.className} aria-current={p["aria-current"]}>
        {p.children}
      </Link>
    );

  const mobile = primaryMobile(groups);
  const toItem = (i: NavGroup["items"][number], raised = false): NavItem => ({
    key: i.key,
    label: t((i.labelKey ?? `appNav.item.${i.key}`) as TKey),
    icon: NAV_ICONS[i.key],
    active: isActive(i, pathname),
    raised,
    render: link(i.to),
  });
  const appNav: NavItem[] = [
    ...mobile.items.slice(0, 2).map((i) => toItem(i)),
    ...(mobile.action ? [toItem(mobile.action, true)] : []),
    ...mobile.items.slice(2).map((i) => toItem(i)),
    {
      key: "menu",
      label: t("appNav.menu"),
      icon: <Menu />,
      active: false,
      render: (p) => (
        <NavDrawer
          groups={groups}
          pathname={pathname}
          tone={tone}
          badges={badges}
          workspace={
            <WorkspaceSwitcher
              picker={picker}
              variant="card"
              tone={tone}
              testId="workspace-switcher-drawer"
            />
          }
          trigger={
            <button type="button" className={p.className} data-testid="nav-menu">
              {p.children}
            </button>
          }
        />
      ),
    },
  ];
  const publicNav: NavItem[] = [
    {
      key: "home",
      label: t("nav.home"),
      icon: <Home />,
      active: pathname === "/",
      render: link("/"),
    },
    {
      key: "sample",
      label: t("nav.sample"),
      icon: <FileSearch />,
      active: pathname.startsWith("/sample"),
      render: link("/sample"),
    },
    {
      key: "rules",
      label: t("nav.rulebook"),
      icon: <ShieldCheck />,
      active: pathname.startsWith("/rules"),
      render: link("/rules"),
    },
    {
      key: "login",
      label: t("nav.signIn"),
      icon: <LogIn />,
      active: pathname.startsWith("/login"),
      mobileOnly: true,
      render: link("/login"),
    },
  ];

  // D206: the public landing and sample have their own marketing chrome (for visitors and signed-in users alike).
  // D223: a visitor opening the rulebook from the landing page keeps that same chrome (signed-in users see it in
  // the app shell, with their navigation).
  // D238: the audience pages and pricing are marketing pages too; sign-in, sign-up and password pages use the same
  // public chrome so a visitor never jumps between two looks before entering the product.
  const publicRulebook = !user && (pathname === "/rules" || pathname.startsWith("/rules/"));
  const authPage =
    !user && ["/login", "/signup", "/forgot-password", "/reset-password"].includes(pathname);
  if (
    pathname === "/" ||
    pathname === "/sample" ||
    pathname.startsWith("/sample/") ||
    pathname === "/pricing" ||
    pathname === "/individuals" ||
    pathname === "/business" ||
    publicRulebook ||
    authPage
  )
    return <PublicLayout>{children}</PublicLayout>;

  return (
    <ActionBarContext.Provider value={slot}>
      <PageTitleContext.Provider value={setPageTitle}>
        <AppShell
          brand={
            <span className="flex min-w-0 items-center gap-2">
              <Link
                to={user ? "/dashboard" : "/"}
                aria-label={t("brand.name")}
                className="shrink-0 rounded-sm"
              >
                <Brand compact={signedIn} size={signedIn ? "sm" : "md"} />
              </Link>
              {signedIn && !isDesktop && <WorkspaceSwitcher picker={picker} />}
            </span>
          }
          nav={!ready ? [] : signedIn ? appNav : publicNav}
          sidebar={
            signedIn ? (
              <AppSidebar
                groups={groups}
                pathname={pathname}
                tone={tone}
                badges={badges}
                workspace={
                  isDesktop ? (
                    <WorkspaceSwitcher picker={picker} variant="card" tone={tone} />
                  ) : undefined
                }
              />
            ) : undefined
          }
          topStart={signedIn ? <TopStart groups={groups} pathname={pathname} /> : undefined}
          actions={
            <>
              {signedIn && <DemoBanner />}
              <LanguageToggle />
              {signedIn && (
                <Suspense fallback={<span className="size-11" />}>
                  <NotificationsBell />
                </Suspense>
              )}
              {ready && <AccountMenu picker={picker} />}
            </>
          }
          mobileActionBar={<div data-slot ref={setSlot} />}
        >
          {signedIn && blocked ? <NotForRole /> : children}
        </AppShell>
      </PageTitleContext.Provider>
    </ActionBarContext.Provider>
  );
}
