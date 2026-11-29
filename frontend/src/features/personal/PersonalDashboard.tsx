import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  CloudUpload,
  Info,
  Lightbulb,
  MessageCircleQuestion,
  RefreshCw,
  Sparkles,
  Wand2,
} from "lucide-react";
import { ErrorState, Page, Skeleton } from "@/components/ui";
import { useI18n, type TKey } from "@/i18n";
import { useAuth } from "@/lib/api/auth";
import { listPromotions, type PromotionListItem } from "@/lib/api/promotions";
import { listDrafts } from "@/lib/api/studio";
import { fetchVersionCards, type PersonalWorkspace } from "@/lib/api/personal";
import { cn } from "@/lib/utils";
import {
  AdActionButton,
  AdThumb,
  CreatorLoop,
  PlanSummary,
  ResultChip,
  findingsLine,
  personalResult,
  useRecheck,
} from "./creator";

export { personalResult } from "./creator";

type Next = {
  body: string;
  cta: string;
  tone: "fix" | "wait" | "start";
  /** A page to open, or — for a failed or never-started check — the version to check again in place. */
  to?: string;
  recheck?: { versionId: string; mode: "retry" | "start" };
};

/**
 * The one next step that matters now, from the user's real advertisements only: fix the first ad that needs fixes,
 * follow a running check, open an ad that was never checked. Null when there is nothing to suggest beyond the
 * primary check (the hero already offers it).
 */
export function nextStep(
  list: Pick<PromotionListItem, "id" | "title" | "current">[],
  t: (k: TKey, p?: Record<string, string | number>) => string,
): Next | null {
  const fix = list.find((p) => personalResult(p).key === "needs_fixes");
  if (fix)
    return {
      body: t("personal.home.next.fix", { title: fix.title }),
      cta: t("personal.home.next.fixCta"),
      to: `/promotions/${fix.id}/fix`,
      tone: "fix",
    };
  const running = list.find((p) => personalResult(p).key === "running");
  if (running)
    return {
      body: t("personal.home.next.running", { title: running.title }),
      cta: t("personal.home.next.runningCta"),
      to: `/promotions/${running.id}`,
      tone: "wait",
    };
  const failed = list.find((p) => personalResult(p).key === "failed");
  if (failed?.current)
    return {
      body: t("me.home.nextFailed", { title: failed.title }),
      cta: t("me.action.retry"),
      recheck: { versionId: failed.current.id, mode: "retry" },
      tone: "start",
    };
  const unchecked = list.find((p) => ["none", "unchecked"].includes(personalResult(p).key));
  if (unchecked)
    return unchecked.current
      ? {
          body: t("personal.home.next.unchecked", { title: unchecked.title }),
          cta: t("me.action.start"),
          recheck: { versionId: unchecked.current.id, mode: "start" },
          tone: "start",
        }
      : {
          body: t("personal.home.next.unchecked", { title: unchecked.title }),
          cta: t("personal.home.next.uncheckedCta"),
          to: `/promotions/${unchecked.id}`,
          tone: "start",
        };
  return null;
}

/**
 * «الرئيسية» of the creator product (CREATOR redesign, D249). One job first: check an ad before publishing it (the
 * hero and its single primary action). Then the one next step (only when there is one), the latest ads each with the
 * action that moves it forward (fix, re-check, follow, open), and — beside them — the plan in one number, Studio
 * drafts and a door to Ask. Everything is read from the server (RLS: own rows only). No statistics wall, no
 * organisation, no review queue, no invented number.
 */
export function PersonalDashboard({ workspace }: { workspace: PersonalWorkspace }) {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const promos = useQuery({
    queryKey: ["personal", "promotions"],
    queryFn: () => listPromotions({ personal: true }),
    // Follow a running check until it finishes (an in-place re-check starts one).
    refetchInterval: (q) =>
      q.state.data?.some((p) => personalResult(p).key === "running") ? 5000 : false,
  });
  const drafts = useQuery({ queryKey: ["personal", "studio-drafts"], queryFn: listDrafts });
  const recheck = useRecheck();

  const list = (promos.data ?? []).filter((p) => p.review_status !== "archived");
  const recent = list.slice(0, 5);
  const recentIds = recent.map((p) => p.current?.id).filter((x): x is string => Boolean(x));
  const cards = useQuery({
    queryKey: ["personal", "version-cards", recentIds, recent.map((p) => p.current?.status)],
    queryFn: () => fetchVersionCards(recentIds),
    enabled: recentIds.length > 0,
  });
  const studioDrafts = (drafts.data ?? []).filter((d) => d.org_id === null);
  const name =
    workspace.display_name ?? (user?.user_metadata?.["display_name"] as string | undefined);
  const date = (s: string) =>
    new Date(s).toLocaleDateString(lang === "ar" ? "ar-SA-u-nu-latn" : "en-GB", {
      day: "numeric",
      month: "short",
    });
  const display = lang === "ar" ? "font-display" : "tracking-tight";
  const next = promos.data ? nextStep(list, t) : null;
  const toFix = list.filter((p) =>
    ["needs_fixes", "review"].includes(personalResult(p).key),
  ).length;

  return (
    <Page className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-8">
      <div className="flex min-w-0 flex-col gap-6">
        {/* 1. The job: check an ad before publishing. One primary action. */}
        <section
          data-testid="personal-dashboard"
          aria-labelledby="personal-hero-title"
          className="relative overflow-hidden rounded-[28px] bg-forest p-6 text-white sm:p-9"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 size-72 rounded-full bg-green/40 blur-3xl ltr:-right-16 rtl:-left-16"
          />
          <div className="relative flex flex-col gap-6">
            <div className="flex flex-col gap-2.5">
              <p className="text-sm text-white/70">
                {name ? t("personal.hello", { name }) : t("personal.helloAnon")}
              </p>
              <h1
                id="personal-hero-title"
                className={cn("text-[28px] leading-tight font-bold sm:text-[38px]", display)}
              >
                {t("me.home.title")}
              </h1>
              <p className="max-w-xl leading-relaxed text-white/75">{t("me.home.body")}</p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <Link
                to="/new"
                data-testid="personal-check"
                className="inline-flex h-13 items-center justify-center gap-2.5 rounded-full bg-mint px-7 text-lg font-bold text-ink transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mint"
              >
                <CloudUpload aria-hidden="true" className="size-5" />
                {t("me.home.cta")}
              </Link>
              <Link
                to="/studio"
                data-testid="personal-create"
                className="inline-flex h-13 items-center justify-center gap-2 rounded-full border border-white/25 px-6 font-medium text-white transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mint"
              >
                <Sparkles aria-hidden="true" className="size-4 text-mint" />
                {t("me.home.studio")}
              </Link>
            </div>
            <div className="flex flex-col gap-3 border-t border-white/10 pt-5">
              <p className="text-xs text-white/60">{t("me.home.formats")}</p>
              <CreatorLoop tone="dark" className="max-sm:hidden" />
            </div>
          </div>
        </section>

        {/* 2. The one next step, from real state. */}
        {next && (
          <section
            aria-labelledby="personal-next"
            data-testid="personal-next"
            className={cn(
              "flex flex-col gap-4 rounded-[20px] border p-5 sm:flex-row sm:items-center sm:justify-between",
              next.tone === "fix"
                ? "border-amber/40 bg-amber-bg"
                : "border-green/25 bg-green-bg/70",
            )}
          >
            <div className="flex items-start gap-3">
              <span
                className={cn(
                  "grid size-10 shrink-0 place-items-center rounded-full",
                  next.tone === "fix" ? "bg-amber/20 text-amber-text" : "bg-green/15 text-green",
                )}
              >
                {next.tone === "fix" ? (
                  <Wand2 aria-hidden="true" className="size-5" />
                ) : (
                  <Lightbulb aria-hidden="true" className="size-5" />
                )}
              </span>
              <div className="flex flex-col gap-0.5">
                <h2 id="personal-next" className="text-sm font-bold text-ink">
                  {t("me.home.nextTitle")}
                </h2>
                <p className="leading-relaxed text-ink/85">{next.body}</p>
              </div>
            </div>
            {next.recheck ? (
              <button
                type="button"
                disabled={recheck.isPending}
                aria-busy={recheck.isPending || undefined}
                onClick={() => recheck.mutate(next.recheck!)}
                className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-green px-5 text-sm font-bold text-white hover:bg-green-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green disabled:opacity-60"
                data-testid="personal-next-recheck"
              >
                <RefreshCw
                  aria-hidden="true"
                  className={cn("size-4", recheck.isPending && "animate-spin")}
                />
                {next.cta}
              </button>
            ) : (
              <Link
                to={next.to!}
                className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-green px-5 text-sm font-bold text-white hover:bg-green-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green"
              >
                {next.cta}
                <ArrowLeft aria-hidden="true" className="size-4 ltr:rotate-180" />
              </Link>
            )}
          </section>
        )}

        {/* 3. Latest ads, each with the action that moves it forward. */}
        <section aria-labelledby="personal-recent-title" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-end justify-between gap-2 px-1">
            <div className="flex flex-col gap-0.5">
              <h2 id="personal-recent-title" className={cn("text-xl font-bold", display)}>
                {t("me.home.recentTitle")}
              </h2>
              {list.length > 0 && (
                <p className="text-sm text-fg-muted">
                  {toFix
                    ? t("me.home.recentToFix", { n: toFix, total: list.length })
                    : t("me.home.recentTotal", { total: list.length })}
                </p>
              )}
            </div>
            {list.length > 0 && (
              <Link
                to="/promotions"
                className="inline-flex items-center gap-1 rounded-sm text-sm font-bold text-green hover:underline focus-visible:outline-2 focus-visible:outline-green"
              >
                {t("me.home.all")}
                <ArrowLeft aria-hidden="true" className="size-3.5 ltr:rotate-180" />
              </Link>
            )}
          </div>
          {promos.isPending ? (
            <Skeleton className="h-56 rounded-[20px]" />
          ) : promos.isError ? (
            <ErrorState title={t("errors.generic")} onRetry={() => void promos.refetch()} />
          ) : list.length === 0 ? (
            <FirstAd />
          ) : (
            <ul
              className="flex flex-col divide-y divide-border overflow-hidden rounded-[20px] border border-border bg-surface"
              data-testid="personal-recent"
            >
              {recent.map((p) => {
                const r = personalResult(p);
                const card = p.current ? cards.data?.get(p.current.id) : undefined;
                const line = findingsLine(card, r.key, t);
                return (
                  <li key={p.id} className="flex items-center gap-3 p-3 sm:gap-4 sm:px-4">
                    <Link
                      to="/promotions/$id"
                      params={{ id: p.id }}
                      className="group flex min-w-0 flex-1 items-center gap-3 rounded-[12px] focus-visible:outline-2 focus-visible:outline-green sm:gap-4"
                    >
                      <AdThumb card={card} title={p.title} kind={p.current?.kind ?? null} />
                      <span className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="truncate font-bold text-ink group-hover:text-green">
                          <bdi>{p.title}</bdi>
                        </span>
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-muted">
                          <ResultChip promotion={p} />
                          <span>{date(p.updated_at)}</span>
                          {line && <span>· {line}</span>}
                        </span>
                      </span>
                    </Link>
                    <AdActionButton promotion={p} recheck={recheck} className="max-sm:hidden" />
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* Beside: the plan in one number, Studio drafts, and a door to Ask. */}
      <aside className="flex flex-col gap-4 lg:sticky lg:top-24">
        <PlanSummary demo={workspace.is_demo} />

        {studioDrafts.length > 0 && (
          <section
            aria-labelledby="personal-drafts"
            className="flex flex-col gap-2 rounded-[20px] border border-border bg-surface p-5"
          >
            <h2 id="personal-drafts" className="text-sm font-bold">
              {t("me.home.drafts")}
            </h2>
            <ul className="-mx-2 flex flex-col">
              {studioDrafts.slice(0, 3).map((d) => (
                <li key={d.id}>
                  <Link
                    to="/studio"
                    search={{ draft: d.id }}
                    className="flex items-center gap-2.5 rounded-[12px] px-2 py-2 text-sm hover:bg-sunken focus-visible:outline-2 focus-visible:outline-green"
                  >
                    <Sparkles aria-hidden="true" className="size-4 shrink-0 text-green" />
                    <span className="min-w-0 flex-1 truncate">
                      <bdi>{d.brief.product.name || t("personal.untitledDraft")}</bdi>
                    </span>
                    <ArrowLeft
                      aria-hidden="true"
                      className="size-3.5 text-fg-muted ltr:rotate-180"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <Link
          to="/ask"
          data-testid="personal-ask"
          className="group flex items-start gap-3 rounded-[20px] border border-border bg-surface p-5 transition-colors hover:border-green/40 focus-visible:outline-2 focus-visible:outline-green"
        >
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-green-bg text-green">
            <MessageCircleQuestion aria-hidden="true" className="size-5" />
          </span>
          <span className="flex flex-col gap-0.5">
            <span className="font-bold text-ink group-hover:text-green">
              {t("me.home.askTitle")}
            </span>
            <span className="text-sm leading-relaxed text-fg-muted">{t("me.home.askBody")}</span>
          </span>
        </Link>
      </aside>

      <p className="flex items-start gap-2 px-1 text-xs leading-relaxed text-fg-muted lg:col-span-2">
        <Info aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
        {t("personal.advisory")}
      </p>
    </Page>
  );
}

/** Empty state for a new user: the loop once, and the primary action. */
function FirstAd() {
  const { t } = useI18n();
  return (
    <div
      className="flex flex-col items-start gap-4 rounded-[20px] border border-dashed border-green/35 bg-green-bg/40 p-6"
      data-testid="personal-first-steps"
    >
      <div className="flex flex-col gap-1">
        <p className="text-lg font-bold">{t("personal.home.empty.title")}</p>
        <p className="text-sm text-fg-muted">{t("me.home.emptyBody")}</p>
      </div>
      <CreatorLoop at="check" />
      <Link
        to="/new"
        className="inline-flex h-11 items-center gap-2 rounded-full bg-green px-5 text-sm font-bold text-white hover:bg-green-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green"
      >
        <CloudUpload aria-hidden="true" className="size-4" />
        {t("personal.home.next.firstCta")}
      </Link>
    </div>
  );
}
