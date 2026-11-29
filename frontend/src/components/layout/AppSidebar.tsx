import * as RDialog from "@radix-ui/react-dialog";
import { Link } from "@tanstack/react-router";
import {
  Activity,
  Archive,
  BadgeCheck,
  BarChart3,
  ChevronDown,
  BookCheck,
  FileCheck2,
  FilePlus2,
  FlaskConical,
  Gauge,
  Inbox,
  LayoutList,
  Megaphone,
  MessageCircleQuestion,
  Package,
  PanelRightClose,
  PanelRightOpen,
  ScrollText,
  Settings2,
  ShieldCheck,
  Sparkles,
  UserRound,
  History,
  Users,
  X,
  CreditCard,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { useI18n, type TKey } from "@/i18n";
import { cn } from "@/lib/utils";
import type { NavEntry, NavGroup, NavKey } from "./navModel";

export const NAV_ICONS: Record<NavKey, ReactNode> = {
  dashboard: <LayoutList />,
  promotions: <Megaphone />,
  new: <FilePlus2 />,
  queue: <Inbox />,
  archive: <Archive />,
  rules: <ShieldCheck />,
  companyRules: <ScrollText />,
  claims: <BadgeCheck />,
  disclaimers: <FileCheck2 />,
  products: <Package />,
  team: <Users />,
  roles: <ShieldCheck />,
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

export const isActive = (i: NavEntry, pathname: string) =>
  i.match.some((m) => pathname === m || pathname.startsWith(`${m}/`));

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

const itemClass = (active: boolean, collapsed: boolean) =>
  cn(
    "flex h-9 items-center gap-2.5 rounded-md px-3 text-sm outline-none transition-colors",
    "focus-visible:ring-2 focus-visible:ring-green [&_svg]:size-4 [&_svg]:shrink-0",
    active ? "bg-green/10 font-medium text-green" : "text-fg hover:bg-sunken",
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
  onNavigate,
}: {
  groups: NavGroup[];
  pathname: string;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const { t } = useI18n();
  const entry = groups.flatMap((g) => g.items).find((i) => i.key === "new");
  if (!entry) return null;
  const label = t((entry.labelKey ?? "appNav.item.new") as TKey);
  const active = isActive(entry, pathname);
  return (
    <Link
      to={entry.to}
      onClick={onNavigate}
      title={collapsed ? label : undefined}
      aria-current={active ? "page" : undefined}
      data-testid="nav-new"
      className={cn(
        "mx-1 mt-2 flex h-11 items-center justify-center gap-2 rounded-full bg-green px-4 text-sm font-bold text-white shadow-[0_8px_20px_-12px_rgb(11_110_79/0.9)] outline-none transition-colors hover:bg-green-hover focus-visible:ring-2 focus-visible:ring-green focus-visible:ring-offset-2 [&_svg]:size-4.5 [&_svg]:shrink-0",
        collapsed && "mx-0 size-11 self-center px-0",
      )}
    >
      {NAV_ICONS.new}
      <span className={cn(collapsed && "sr-only")}>{label}</span>
    </Link>
  );
}

function Groups({
  groups,
  pathname,
  collapsed,
  onNavigate,
}: {
  groups: NavGroup[];
  pathname: string;
  collapsed: boolean;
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
        if (!items.length) return null;
        const label = t((g.labelKey ?? `appNav.group.${g.key}`) as TKey);
        const holdsActive = items.some((i) => isActive(i, pathname));
        // A foldable group: the user's choice wins, else the role default; the current page is never hidden.
        const open =
          collapsed ||
          !g.collapsible ||
          holdsActive ||
          (folded[g.key] ?? !(g.open ?? true)) === false;
        const listId = `nav-list-${g.key}`;
        return (
          <section key={g.key} aria-labelledby={`nav-${g.key}`} className="flex flex-col gap-0.5">
            {g.collapsible && !collapsed ? (
              <h2 id={`nav-${g.key}`} className="px-1 pt-4 pb-1">
                <button
                  type="button"
                  aria-expanded={open}
                  aria-controls={listId}
                  disabled={holdsActive}
                  onClick={() => toggle(g.key, open)}
                  className="flex w-full items-center justify-between rounded-md px-2 py-0.5 text-xs font-medium text-fg-muted hover:text-fg focus-visible:outline-2 focus-visible:outline-green disabled:cursor-default disabled:hover:text-fg-muted"
                >
                  {label}
                  <ChevronDown
                    aria-hidden="true"
                    className={cn(
                      "size-3.5 transition-transform",
                      !open && "-rotate-90 rtl:rotate-90",
                    )}
                  />
                </button>
              </h2>
            ) : (
              <h2
                id={`nav-${g.key}`}
                className={cn(
                  "px-3 pt-4 pb-1 text-xs font-medium text-fg-muted",
                  collapsed && "sr-only",
                )}
              >
                {label}
              </h2>
            )}
            <div id={listId} hidden={!open} className="flex flex-col gap-0.5">
              {items.map((i) => {
                const active = isActive(i, pathname);
                const itemLabel = t((i.labelKey ?? `appNav.item.${i.key}`) as TKey);
                return (
                  <Link
                    key={i.key}
                    to={i.to}
                    onClick={onNavigate}
                    title={collapsed ? itemLabel : undefined}
                    aria-current={active ? "page" : undefined}
                    data-testid={`nav-${i.key}`}
                    className={itemClass(active, collapsed)}
                  >
                    {NAV_ICONS[i.key]}
                    <span className={cn(collapsed && "sr-only")}>{itemLabel}</span>
                  </Link>
                );
              })}
            </div>
          </section>
        );
      })}
    </>
  );
}

/** Desktop sidebar: grouped sections, active state, collapsible to icons (remembered per browser). */
export function AppSidebar({ groups, pathname }: { groups: NavGroup[]; pathname: string }) {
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
    <nav
      aria-label={t("nav.mainNav")}
      data-testid="app-sidebar"
      className={cn("flex flex-col gap-1 px-2 pb-6", collapsed ? "w-16" : "w-60")}
    >
      <button
        type="button"
        onClick={toggle}
        aria-label={collapsed ? t("appNav.expand") : t("appNav.collapse")}
        aria-expanded={!collapsed}
        className="mt-3 flex h-9 items-center justify-center self-end rounded-md px-2 text-fg-muted hover:bg-sunken [&_svg]:size-4"
      >
        {collapsed ? (
          <PanelRightOpen className="flip-rtl" />
        ) : (
          <PanelRightClose className="flip-rtl" />
        )}
      </button>
      <PrimaryAction groups={groups} pathname={pathname} collapsed={collapsed} />
      <Groups groups={groups} pathname={pathname} collapsed={collapsed} />
    </nav>
  );
}

/** Mobile: the full navigation in a side drawer opened from the bottom bar's «القائمة». */
export function NavDrawer({
  groups,
  pathname,
  trigger,
}: {
  groups: NavGroup[];
  pathname: string;
  trigger: ReactNode;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <RDialog.Root open={open} onOpenChange={setOpen}>
      <RDialog.Trigger asChild>{trigger}</RDialog.Trigger>
      <RDialog.Portal>
        <RDialog.Overlay className="fixed inset-0 z-50 bg-ink/40" />
        <RDialog.Content
          className="fixed inset-y-0 start-0 z-50 flex w-72 max-w-[85vw] flex-col overflow-y-auto bg-surface p-2 shadow-overlay"
          aria-describedby={undefined}
        >
          <div className="flex items-center justify-between px-3 py-2">
            <RDialog.Title className="font-bold">{t("appNav.menu")}</RDialog.Title>
            <RDialog.Close
              aria-label={t("common.close")}
              className="grid size-10 place-items-center rounded-md hover:bg-sunken [&_svg]:size-5"
            >
              <X />
            </RDialog.Close>
          </div>
          <nav aria-label={t("nav.mainNav")} className="flex flex-col">
            <PrimaryAction
              groups={groups}
              pathname={pathname}
              collapsed={false}
              onNavigate={() => setOpen(false)}
            />
            <Groups
              groups={groups}
              pathname={pathname}
              collapsed={false}
              onNavigate={() => setOpen(false)}
            />
          </nav>
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}
