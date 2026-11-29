// The signed-in sidebar for both account types (D249 shell). One component, two identities:
// - the creator shell (personal workspace): a light panel, the check as its green primary button, one flat list and a
//   plan-and-usage card at the foot;
// - the business shell (organisation): a forest panel in the brand's dark identity, the workspace card (organisation
//   and role) on top, «إعلان جديد» in gold, the daily work without a heading, then foldable reference, tracking and
//   organisation groups.
// Entries come only from navModel (the permission matrix); this file decides presentation, never visibility.
import * as RDialog from "@radix-ui/react-dialog";
import { Link } from "@tanstack/react-router";
import {
  Activity,
  Archive,
  BadgeCheck,
  BarChart3,
  BookCheck,
  BookOpenText,
  ChevronDown,
  CreditCard,
  FileCheck2,
  FlaskConical,
  Gauge,
  History,
  Home,
  Inbox,
  KeyRound,
  Megaphone,
  MessageCircleQuestion,
  Package,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  ScrollText,
  Settings2,
  Sparkles,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { Brand } from "@/components/ui";
import { useI18n, type TKey } from "@/i18n";
import { cn } from "@/lib/utils";
import { isActive, type NavEntry, type NavGroup, type NavKey } from "./navModel";
import { PlanCard } from "./PlanCard";

export const NAV_ICONS: Record<NavKey, ReactNode> = {
  dashboard: <Home />,
  promotions: <Megaphone />,
  new: <Plus />,
  queue: <Inbox />,
  archive: <Archive />,
  rules: <BookOpenText />,
  companyRules: <ScrollText />,
  claims: <BadgeCheck />,
  disclaimers: <FileCheck2 />,
  products: <Package />,
  team: <Users />,
  roles: <KeyRound />,
  features: <Settings2 />,
  analytics: <BarChart3 />,
  audit: <History />,
  ask: <MessageCircleQuestion />,
  studio: <Sparkles />,
  settings: <UserRound />,
  billing: <CreditCard />,
  adminMetrics: <Activity />,
  adminRules: <BookCheck />,
  adminEval: <FlaskConical />,
  adminCalibration: <Gauge />,
};

export type SidebarTone = "light" | "dark";

export { isActive };

const label = (t: (k: TKey) => string, i: NavEntry) =>
  t((i.labelKey ?? `appNav.item.${i.key}`) as TKey);

const COLLAPSE_KEY = "saleem.sidebarCollapsed";
const readCollapsed = () => {
  try {
    return localStorage.getItem(COLLAPSE_KEY) === "1";
  } catch {
    return false;
  }
};

const GROUPS_KEY = "saleem.navGroups";
const readFolded = (): Record<string, boolean> => {
  try {
    return JSON.parse(localStorage.getItem(GROUPS_KEY) ?? "{}") as Record<string, boolean>;
  } catch {
    return {};
  }
};

const TONE = {
  light: {
    panel: "bg-card text-fg",
    item: "text-fg/80 hover:bg-sunken hover:text-fg",
    active: "bg-green-bg font-semibold text-green before:bg-green",
    heading: "text-fg-muted hover:text-fg",
    ring: "focus-visible:ring-green",
    cta: "bg-green text-white hover:bg-green-hover shadow-[0_10px_24px_-14px_rgb(11_110_79/0.9)]",
    badge: "bg-green text-white",
    divider: "border-border",
    muted: "text-fg-muted hover:bg-sunken",
  },
  dark: {
    panel: "bg-forest text-cream",
    item: "text-cream/75 hover:bg-white/[0.07] hover:text-white",
    active: "bg-white/[0.11] font-semibold text-white before:bg-gold",
    heading: "text-cream/50 hover:text-cream",
    ring: "focus-visible:ring-gold",
    cta: "bg-gold text-forest hover:bg-[#d6b77c] shadow-[0_10px_24px_-14px_rgb(201_168_106/0.9)]",
    badge: "bg-gold text-forest",
    divider: "border-white/10",
    muted: "text-cream/60 hover:bg-white/[0.07] hover:text-cream",
  },
} as const;

const itemClass = (tone: SidebarTone, active: boolean, collapsed: boolean) =>
  cn(
    "relative flex h-10 items-center gap-3 rounded-[10px] px-3 text-[14px] outline-none transition-colors",
    "focus-visible:ring-2 [&_svg]:size-[18px] [&_svg]:shrink-0",
    // The active entry carries a short bar on its start edge (reads in RTL and LTR).
    "before:absolute before:inset-y-2 before:start-0 before:w-[3px] before:rounded-full before:content-['']",
    TONE[tone].ring,
    active ? TONE[tone].active : cn(TONE[tone].item, "before:bg-transparent"),
    collapsed && "justify-center px-0",
  );

/**
 * The role's main action («افحص إعلاناً» / «إعلان جديد»), lifted out of the list into one clear button at the top of
 * the navigation. Same entry and test id as before (nav-new), so the route guard and checks are unchanged.
 */
function PrimaryAction({
  groups,
  pathname,
  collapsed,
  tone,
  onNavigate,
}: {
  groups: NavGroup[];
  pathname: string;
  collapsed: boolean;
  tone: SidebarTone;
  onNavigate?: () => void;
}) {
  const { t } = useI18n();
  const entry = groups.flatMap((g) => g.items).find((i) => i.key === "new");
  if (!entry) return null;
  const text = label(t, entry);
  return (
    <Link
      to={entry.to}
      onClick={onNavigate}
      title={collapsed ? text : undefined}
      aria-current={isActive(entry, pathname) ? "page" : undefined}
      data-testid="nav-new"
      className={cn(
        "mb-2 flex h-11 items-center justify-center gap-2 rounded-[12px] px-4 text-sm font-bold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 [&_svg]:size-[18px] [&_svg]:shrink-0",
        TONE[tone].cta,
        TONE[tone].ring,
        tone === "dark" && "focus-visible:ring-offset-forest",
        collapsed && "size-11 self-center px-0",
      )}
    >
      {NAV_ICONS.new}
      <span className={cn(collapsed && "sr-only")}>{text}</span>
    </Link>
  );
}

function NavLink({
  entry,
  pathname,
  collapsed,
  tone,
  badge,
  onNavigate,
}: {
  entry: NavEntry;
  pathname: string;
  collapsed: boolean;
  tone: SidebarTone;
  badge?: number;
  onNavigate?: () => void;
}) {
  const { t } = useI18n();
  const active = isActive(entry, pathname);
  const text = label(t, entry);
  return (
    <Link
      to={entry.to}
      onClick={onNavigate}
      title={collapsed ? text : undefined}
      aria-current={active ? "page" : undefined}
      data-testid={`nav-${entry.key}`}
      className={itemClass(tone, active, collapsed)}
    >
      {NAV_ICONS[entry.key]}
      <span className={cn("min-w-0 flex-1 truncate", collapsed && "sr-only")}>{text}</span>
      {badge ? (
        <span
          className={cn(
            "grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[11px] font-bold tabular-nums",
            TONE[tone].badge,
            collapsed && "absolute -top-0.5 end-0.5 h-4 min-w-4 px-1 text-[10px]",
          )}
        >
          {badge > 99 ? "99+" : badge}
          <span className="sr-only"> {t("work.shell.queueBadge", { n: badge })}</span>
        </span>
      ) : null}
    </Link>
  );
}

function Groups({
  groups,
  pathname,
  collapsed,
  tone,
  badges,
  onNavigate,
}: {
  groups: NavGroup[];
  pathname: string;
  collapsed: boolean;
  tone: SidebarTone;
  badges?: Partial<Record<NavKey, number>>;
  onNavigate?: () => void;
}) {
  const { t } = useI18n();
  const [folded, setFolded] = useState(readFolded);
  const toggle = (key: string, open: boolean) => {
    const next = { ...folded, [key]: !open };
    setFolded(next);
    try {
      localStorage.setItem(GROUPS_KEY, JSON.stringify(next));
    } catch {
      /* storage unavailable */
    }
  };
  return (
    <>
      {groups.map((g) => {
        const items = g.items.filter((i) => i.key !== "new");
        if (!items.length || g.footer) return null;
        const heading = t((g.labelKey ?? `appNav.group.${g.key}`) as TKey);
        const holdsActive = items.some((i) => isActive(i, pathname));
        // A foldable group: the user's choice wins, else the role default; the current page is never hidden.
        const open =
          collapsed ||
          !g.collapsible ||
          holdsActive ||
          (folded[g.key] ?? !(g.open ?? true)) === false;
        const listId = `nav-list-${g.key}`;
        return (
          <section
            key={g.key}
            aria-labelledby={g.bare ? undefined : `nav-${g.key}`}
            aria-label={g.bare ? heading : undefined}
            className={cn("flex flex-col gap-0.5", !g.bare && "pt-4")}
          >
            {g.bare ? null : g.collapsible && !collapsed ? (
              <h2 id={`nav-${g.key}`} className="pb-1">
                <button
                  type="button"
                  aria-expanded={open}
                  aria-controls={listId}
                  disabled={holdsActive}
                  onClick={() => toggle(g.key, open)}
                  className={cn(
                    "flex w-full items-center justify-between rounded-md px-3 py-0.5 text-[11px] font-semibold tracking-wide uppercase outline-none focus-visible:ring-2 disabled:cursor-default",
                    TONE[tone].heading,
                    TONE[tone].ring,
                  )}
                >
                  {heading}
                  <ChevronDown
                    aria-hidden="true"
                    className={cn(
                      "size-3.5 transition-transform",
                      !open && "-rotate-90 rtl:rotate-90",
                      holdsActive && "opacity-0",
                    )}
                  />
                </button>
              </h2>
            ) : (
              <h2
                id={`nav-${g.key}`}
                className={cn(
                  "px-3 pb-1 text-[11px] font-semibold tracking-wide uppercase",
                  TONE[tone].heading,
                  collapsed && "sr-only",
                )}
              >
                {heading}
              </h2>
            )}
            <div id={listId} hidden={!open} className="flex flex-col gap-0.5">
              {items.map((i) => (
                <NavLink
                  key={i.key}
                  entry={i}
                  pathname={pathname}
                  collapsed={collapsed}
                  tone={tone}
                  badge={badges?.[i.key]}
                  onNavigate={onNavigate}
                />
              ))}
            </div>
          </section>
        );
      })}
    </>
  );
}

/** The foot of the list: the personal plan card (the billing entry) and settings. */
function Footer({
  groups,
  pathname,
  collapsed,
  tone,
  onNavigate,
}: {
  groups: NavGroup[];
  pathname: string;
  collapsed: boolean;
  tone: SidebarTone;
  onNavigate?: () => void;
}) {
  const items = groups.filter((g) => g.footer).flatMap((g) => g.items);
  if (!items.length) return null;
  return (
    <div className={cn("mt-auto flex flex-col gap-1 border-t pt-3", TONE[tone].divider)}>
      {items.map((i) =>
        i.key === "billing" && !collapsed ? (
          <PlanCard key={i.key} entry={i} pathname={pathname} onNavigate={onNavigate} />
        ) : (
          <NavLink
            key={i.key}
            entry={i}
            pathname={pathname}
            collapsed={collapsed}
            tone={tone}
            onNavigate={onNavigate}
          />
        ),
      )}
    </div>
  );
}

interface PanelProps {
  groups: NavGroup[];
  pathname: string;
  tone: SidebarTone;
  /** The workspace card (switcher) shown under the logo. */
  workspace?: ReactNode;
  badges?: Partial<Record<NavKey, number>>;
}

/** Desktop sidebar: full height, logo and workspace card on top, the list, the footer; folds to icons. */
export function AppSidebar({ groups, pathname, tone, workspace, badges }: PanelProps) {
  const { t } = useI18n();
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem(COLLAPSE_KEY, next ? "1" : "0");
    } catch {
      /* storage unavailable */
    }
  };
  return (
    <div
      className={cn(
        "flex h-full flex-col transition-[width] duration-200",
        TONE[tone].panel,
        collapsed ? "w-[72px]" : "w-64",
      )}
      data-shell={tone === "dark" ? "business" : "creator"}
    >
      <div
        className={cn("flex h-16 shrink-0 items-center px-4", collapsed && "justify-center px-0")}
      >
        <Link
          to="/dashboard"
          aria-label={t("brand.name")}
          className={cn("rounded-sm outline-none focus-visible:ring-2", TONE[tone].ring)}
        >
          <Brand inverse={tone === "dark"} compact={collapsed} size="sm" />
        </Link>
      </div>
      {workspace && <div className={cn("px-3 pb-3", collapsed && "px-2")}>{workspace}</div>}
      <nav
        aria-label={t("nav.mainNav")}
        data-testid="app-sidebar"
        className="flex min-h-0 flex-1 flex-col px-3 pb-3"
      >
        <PrimaryAction groups={groups} pathname={pathname} collapsed={collapsed} tone={tone} />
        <div className="-mx-1 flex min-h-0 flex-1 flex-col overflow-y-auto px-1 pb-2">
          <Groups
            groups={groups}
            pathname={pathname}
            collapsed={collapsed}
            tone={tone}
            badges={badges}
          />
          <Footer groups={groups} pathname={pathname} collapsed={collapsed} tone={tone} />
        </div>
      </nav>
      <div className={cn("shrink-0 border-t px-3 py-2", TONE[tone].divider)}>
        <button
          type="button"
          onClick={toggle}
          aria-label={collapsed ? t("appNav.expand") : t("appNav.collapse")}
          aria-expanded={!collapsed}
          className={cn(
            "flex h-9 w-full items-center gap-2 rounded-md px-3 text-xs outline-none focus-visible:ring-2 [&_svg]:size-4",
            TONE[tone].muted,
            TONE[tone].ring,
            collapsed && "justify-center px-0",
          )}
        >
          {collapsed ? (
            <PanelRightOpen aria-hidden="true" className="flip-rtl" />
          ) : (
            <PanelRightClose aria-hidden="true" className="flip-rtl" />
          )}
          {!collapsed && t("appNav.collapse")}
        </button>
      </div>
    </div>
  );
}

/** Mobile: the whole sidebar in a drawer opened from the bottom bar's «القائمة». */
export function NavDrawer({
  groups,
  pathname,
  tone,
  workspace,
  badges,
  trigger,
}: PanelProps & { trigger: ReactNode }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <RDialog.Root open={open} onOpenChange={setOpen}>
      <RDialog.Trigger asChild>{trigger}</RDialog.Trigger>
      <RDialog.Portal>
        <RDialog.Overlay className="fixed inset-0 z-50 bg-ink/40" />
        <RDialog.Content
          className={cn(
            "fixed inset-y-0 start-0 z-50 flex w-80 max-w-[86vw] flex-col overflow-y-auto p-3 shadow-overlay",
            TONE[tone].panel,
          )}
          aria-describedby={undefined}
        >
          <div className="flex items-center justify-between ps-1 pb-3">
            <RDialog.Title className="sr-only">{t("appNav.menu")}</RDialog.Title>
            <Brand inverse={tone === "dark"} size="sm" />
            <RDialog.Close
              aria-label={t("common.close")}
              className={cn(
                "grid size-10 place-items-center rounded-md outline-none focus-visible:ring-2 [&_svg]:size-5",
                TONE[tone].muted,
                TONE[tone].ring,
              )}
            >
              <X />
            </RDialog.Close>
          </div>
          {workspace && <div className="pb-3">{workspace}</div>}
          <nav aria-label={t("nav.mainNav")} className="flex flex-1 flex-col">
            <PrimaryAction
              groups={groups}
              pathname={pathname}
              collapsed={false}
              tone={tone}
              onNavigate={close}
            />
            <Groups
              groups={groups}
              pathname={pathname}
              collapsed={false}
              tone={tone}
              badges={badges}
              onNavigate={close}
            />
            <Footer
              groups={groups}
              pathname={pathname}
              collapsed={false}
              tone={tone}
              onNavigate={close}
            />
          </nav>
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}
