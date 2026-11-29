import { Languages } from "lucide-react";
import { useId, type ReactNode } from "react";
import { useI18n } from "@/i18n";
import { cn } from "@/lib/utils";
import {
  LOGO_COLORS,
  LOGO_VIEWBOX,
  MARK_GOLD_PATH,
  MARK_GREEN_PATH,
  MARK_VIEWBOX,
  WORDMARK_PATH,
} from "./brandPaths";

/** LanguageToggle — switches AR ⇄ EN; the label is shown in the target language. */
export function LanguageToggle({ className }: { className?: string }) {
  const { lang, setLang, t } = useI18n();
  const target = lang === "ar" ? "en" : "ar";
  return (
    <button
      type="button"
      onClick={() => setLang(target)}
      lang={target}
      aria-label={`${t("nav.language")}: ${t("nav.switchTo")}`}
      className={cn(
        "inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-fg hover:bg-line/60",
        className,
      )}
    >
      <Languages aria-hidden="true" className="size-4.5" />
      {t("nav.switchTo")}
    </button>
  );
}

/**
 * Brand — the SALEEM logo (Arabic wordmark «سليم» and the check symbol), traced from the supplied logo
 * (docs/brand/saleem-logo-source.png → scripts/brand/build-brand.mjs). Brand inks: forest green, and gold with the logo's light sheen; `inverse` for dark surfaces.
 * `compact` shows the symbol alone where the wordmark is too large.
 */
export function Brand({
  className,
  inverse,
  compact,
  size = "md",
}: {
  className?: string;
  inverse?: boolean;
  compact?: boolean;
  size?: "sm" | "md" | "lg";
}) {
  const { t } = useI18n();
  const h = { sm: "h-[26px]", md: "h-8", lg: "h-12" }[size];
  const word = inverse ? LOGO_COLORS.cream : LOGO_COLORS.word;
  const green = inverse ? LOGO_COLORS.greenOnDark : LOGO_COLORS.green;
  // The gold stroke keeps the logo's soft top-to-bottom sheen (sampled from the supplied artwork).
  const goldId = `saleem-gold-${useId().replace(/:/g, "")}`;
  const [goldTop, goldBottom] = inverse
    ? [LOGO_COLORS.goldOnDark, LOGO_COLORS.goldOnDark]
    : [LOGO_COLORS.goldTop, LOGO_COLORS.goldBottom];
  return (
    <span className={cn("inline-flex items-center", className)} data-testid="brand-logo">
      <svg
        viewBox={compact ? MARK_VIEWBOX : LOGO_VIEWBOX}
        role="img"
        aria-label={t("brand.name")}
        // The dots under «ي» hang below the letters, so the wordmark's visual centre sits above the box centre:
        // nudge it down so it lines up with the navigation text beside it.
        className={cn(h, "w-auto shrink-0", !compact && "translate-y-[12%]")}
      >
        <defs>
          <linearGradient id={goldId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={goldTop} />
            <stop offset="1" stopColor={goldBottom} />
          </linearGradient>
        </defs>
        {!compact && <path fill={word} fillRule="evenodd" d={WORDMARK_PATH} />}
        <path fill={green} fillRule="evenodd" d={MARK_GREEN_PATH} />
        <path fill={`url(#${goldId})`} fillRule="evenodd" d={MARK_GOLD_PATH} />
      </svg>
    </span>
  );
}

export interface NavItem {
  key: string;
  label: string;
  icon: ReactNode;
  active: boolean;
  /** Only in the mobile bottom bar (e.g. sign-in, shown as a button in the desktop top bar). */
  mobileOnly?: boolean;
  /** The role's main action in the mobile bottom bar: a raised round button in the middle. */
  raised?: boolean;
  /** Rendered link element — keeps the shell router-agnostic. */
  render: (props: { className: string; children: ReactNode; "aria-current"?: "page" }) => ReactNode;
}

interface AppShellProps {
  brand: ReactNode;
  nav: NavItem[];
  /** Right/left-end actions in the top bar (language toggle, account menu). */
  actions?: ReactNode;
  /** Sticky bar above the bottom nav on mobile (primary page action). */
  mobileActionBar?: ReactNode;
  children: ReactNode;
  /** Hide the bottom nav (e.g. signed-out marketing pages). */
  hideMobileNav?: boolean;
  /**
   * Signed-in app frame (D249): a full-height sidebar on desktop holding the logo, the workspace and the navigation;
   * `nav` is then the mobile bottom bar, `brand` the mobile top bar's start, and `topStart` the desktop top bar's
   * start (back link or section name).
   */
  sidebar?: ReactNode;
  topStart?: ReactNode;
}

/**
 * AppShell — top bar (brand, primary nav, actions) on desktop; top bar + bottom tab bar
 * on mobile. Includes a skip link and a single <main> landmark.
 */
export function AppShell({
  brand,
  nav,
  actions,
  mobileActionBar,
  children,
  hideMobileNav,
  sidebar,
  topStart,
}: AppShellProps) {
  const { t } = useI18n();
  if (sidebar)
    return (
      <div className="flex min-h-dvh bg-paper">
        <SkipLink />
        <aside className="no-print sticky top-0 z-30 hidden h-dvh shrink-0 border-e border-border md:block">
          {sidebar}
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="no-print sticky top-0 z-40 border-b border-border bg-paper/90 backdrop-blur supports-[backdrop-filter]:bg-paper/75">
            <div className="flex h-14 items-center gap-3 px-4 sm:px-6 md:h-16 md:px-8">
              <div className="flex min-w-0 items-center gap-2 md:hidden">{brand}</div>
              <div className="hidden min-w-0 items-center md:flex">{topStart}</div>
              <div className="ms-auto flex shrink-0 items-center gap-1">{actions}</div>
            </div>
          </header>
          <main
            id="main"
            tabIndex={-1}
            className={cn("min-w-0 flex-1 outline-none", !hideMobileNav && "pb-24 md:pb-0")}
          >
            {children}
          </main>
        </div>
        {!hideMobileNav && <MobileBar nav={nav} actionBar={mobileActionBar} />}
      </div>
    );
  return (
    <div className="flex min-h-dvh flex-col">
      <SkipLink />
      <header className="no-print sticky top-0 z-40 border-b border-border bg-paper/92 backdrop-blur supports-[backdrop-filter]:bg-paper/80">
        <div
          className={cn(
            "mx-auto flex h-16 items-center gap-6 px-4 sm:px-8",
            !sidebar && "max-w-[1200px]",
          )}
        >
          {brand}
          {/* With a sidebar, the top bar has no nav (one navigation landmark, no duplicate drawer). */}
          {!sidebar && (
            <nav
              aria-label={t("nav.mainNav")}
              className="hidden h-full items-stretch gap-1 md:flex"
            >
              {nav
                .filter((i) => !i.mobileOnly)
                .map((item) => (
                  <span key={item.key} className="flex">
                    {item.render({
                      className: cn(
                        "relative inline-flex items-center px-3 text-[15px] font-medium transition-colors duration-150",
                        "after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full",
                        item.active ? "text-fg after:bg-green" : "text-fg-muted hover:text-fg",
                      ),
                      children: item.label,
                      ...(item.active ? { "aria-current": "page" as const } : {}),
                    })}
                  </span>
                ))}
            </nav>
          )}
          <div className="ms-auto flex items-center gap-1">{actions}</div>
        </div>
      </header>

      <div className="flex flex-1">
        {sidebar && (
          <aside className="no-print sticky top-16 hidden h-[calc(100dvh-4rem)] shrink-0 overflow-y-auto border-e border-border md:block">
            {sidebar}
          </aside>
        )}
        <main
          id="main"
          tabIndex={-1}
          className={cn("min-w-0 flex-1 outline-none", !hideMobileNav && "pb-24 md:pb-0")}
        >
          {children}
        </main>
      </div>

      {!hideMobileNav && <MobileBar nav={nav} actionBar={mobileActionBar} />}
    </div>
  );
}

function SkipLink() {
  const { t } = useI18n();
  return (
    <a
      href="#main"
      className="sr-only z-[60] rounded-md bg-ink px-4 py-2 text-paper focus:not-sr-only focus:fixed focus:start-4 focus:top-4"
    >
      {t("common.skipToContent")}
    </a>
  );
}

/** The mobile bottom bar: destinations, with the role's main action as a raised round button in the middle. */
function MobileBar({ nav, actionBar }: { nav: NavItem[]; actionBar?: ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="no-print fixed inset-x-0 bottom-0 z-40 md:hidden">
      {actionBar && (
        <div className="border-t border-border bg-surface/95 px-4 py-3 backdrop-blur [&:has(>[data-slot]:empty)]:hidden">
          {actionBar}
        </div>
      )}
      <nav
        aria-label={t("nav.mainNav")}
        className="grid border-t border-border bg-surface pb-[env(safe-area-inset-bottom)]"
        style={{ gridTemplateColumns: `repeat(${nav.length}, minmax(0, 1fr))` }}
      >
        {nav.map((item) => (
          <span key={item.key} className="flex justify-center">
            {item.render({
              className: item.raised
                ? cn(
                    "flex min-h-14 flex-1 flex-col items-center justify-end gap-0.5 pb-1.5 text-[11px] font-semibold text-green",
                    "[&>svg]:-mt-5 [&>svg]:box-content [&>svg]:size-6 [&>svg]:rounded-full [&>svg]:border-4 [&>svg]:border-surface [&>svg]:bg-green [&>svg]:p-2.5 [&>svg]:text-white [&>svg]:shadow-[0_8px_18px_-8px_rgb(11_110_79/0.9)]",
                  )
                : cn(
                    "flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium [&_svg]:size-5",
                    item.active ? "text-green" : "text-fg-muted",
                  ),
              children: (
                <>
                  {item.icon}
                  <span className="max-w-full truncate px-0.5">{item.label}</span>
                </>
              ),
              ...(item.active ? { "aria-current": "page" as const } : {}),
            })}
          </span>
        ))}
      </nav>
    </div>
  );
}

/** PageHeader — page title, optional description, and actions (one primary). */
export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  eyebrow?: ReactNode;
  className?: string;
}) {
  const { lang } = useI18n();
  return (
    <div
      className={cn("flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between", className)}
    >
      <div className="min-w-0">
        {eyebrow && <div className="mb-2">{eyebrow}</div>}
        <h1
          className={cn(
            "text-2xl font-bold text-fg sm:text-3xl",
            lang === "ar" ? "font-display" : "font-sans tracking-tight",
          )}
        >
          {title}
        </h1>
        {description && <p className="prose-measure mt-1.5 text-fg-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/** Page — standard page container (max 1200px, 16/32px gutters, vertical rhythm). */
export function Page({
  children,
  className,
  narrow,
  wide,
}: {
  children: ReactNode;
  className?: string;
  narrow?: boolean;
  /** Workspaces (advertisement review, queue): use the screen up to 1600px. */
  wide?: boolean;
}) {
  return (
    <div
      className={cn(
        "mx-auto w-full px-4 py-6 sm:px-8 sm:py-10",
        narrow ? "max-w-[880px]" : wide ? "max-w-[1600px]" : "max-w-[1200px]",
        className,
      )}
    >
      {children}
    </div>
  );
}
