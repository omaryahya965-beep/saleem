import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  CloudUpload,
  FileText,
  Film,
  Image as ImageIcon,
  Info,
  Lightbulb,
  MessageCircleQuestion,
  Sparkles,
} from "lucide-react";
import type { ReactNode } from "react";
import { Card, ErrorState, Page, ProgressBar, Skeleton, StatusChip } from "@/components/ui";
import { useI18n, type TKey } from "@/i18n";
import { useAuth } from "@/lib/api/auth";
import { listPromotions, type PromotionListItem } from "@/lib/api/promotions";
import { listDrafts } from "@/lib/api/studio";
import {
  fetchPersonalAllowances,
  fetchVersionCards,
  type PersonalWorkspace,
  type VersionCard,
} from "@/lib/api/personal";
import { cn } from "@/lib/utils";

/** The personal result of an advertisement: the automated result of its current version (never an approval). */
export function personalResult(p: Pick<PromotionListItem, "current">): {
  key: "none" | "unchecked" | "running" | "failed" | "ready" | "needs_fixes" | "review";
  tone: "neutral" | "processing" | "violation" | "ready" | "warning";
} {
  const v = p.current;
  if (!v) return { key: "none", tone: "neutral" };
  if (v.status === "failed") return { key: "failed", tone: "violation" };
  // D219: a version that was uploaded but never sent for analysis is «not checked», not «being checked».
  if (v.status === "queued") return { key: "unchecked", tone: "neutral" };
  if (v.status !== "done") return { key: "running", tone: "processing" };
  if (v.overall_status === "ready") return { key: "ready", tone: "ready" };
  if (v.overall_status === "needs_fixes") return { key: "needs_fixes", tone: "violation" };
  return { key: "review", tone: "warning" };
}

type Next = { body: string; cta: string; to: string };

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
    };
  const running = list.find((p) => personalResult(p).key === "running");
  if (running)
    return {
      body: t("personal.home.next.running", { title: running.title }),
      cta: t("personal.home.next.runningCta"),
      to: `/promotions/${running.id}`,
    };
  const unchecked = list.find((p) => ["none", "unchecked"].includes(personalResult(p).key));
  if (unchecked)
    return {
      body: t("personal.home.next.unchecked", { title: unchecked.title }),
      cta: t("personal.home.next.uncheckedCta"),
      to: `/promotions/${unchecked.id}`,
    };
  return null;
}

const clock = (s: number) => {
  const n = Math.round(s);
  return `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
};

/**
 * «الرئيسية» of the personal workspace (FE redesign; supersedes the D219/D221 home). One job first: check an ad before
 * publishing it. Then the single next step (only when there is one), the latest ads with their results, and the plan.
 * Everything is read from the server (RLS: own rows only). No statistics tiles, no organisation, no review queue,
 * no invented number.
 */
export function PersonalDashboard({ workspace }: { workspace: PersonalWorkspace }) {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const promos = useQuery({
    queryKey: ["personal", "promotions"],
    queryFn: () => listPromotions({ personal: true }),
  });
  const drafts = useQuery({ queryKey: ["personal", "studio-drafts"], queryFn: listDrafts });
  const allowances = useQuery({
    queryKey: ["personal", "allowances"],
    queryFn: fetchPersonalAllowances,
  });

  const list = promos.data ?? [];
  const recent = list.slice(0, 5);
  const recentIds = recent.map((p) => p.current?.id).filter((x): x is string => Boolean(x));
  const cards = useQuery({
    queryKey: ["personal", "version-cards", recentIds],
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

  return (
    <Page className="flex flex-col gap-8">
      {/* 1. The job: check an ad before publishing (primary), with the one next step beside it. */}
      <section
        data-testid="personal-dashboard"
        aria-labelledby="personal-hero-title"
        className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]"
      >
        <div className="flex flex-col gap-5 rounded-[24px] border border-border bg-card p-6 sm:p-8">
          <div className="flex flex-col gap-2">
            <p className="text-sm text-fg-muted">
              {name ? t("personal.hello", { name }) : t("personal.helloAnon")}
            </p>
            <h1
              id="personal-hero-title"
              className={cn("text-3xl leading-snug font-bold text-ink sm:text-[34px]", display)}
            >
              {t("me.home.title")}
            </h1>
            <p className="max-w-xl leading-relaxed text-fg-muted">{t("me.home.body")}</p>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Link
              to="/new"
              data-testid="personal-check"
              className="inline-flex h-12 items-center gap-2.5 rounded-full bg-green px-6 font-bold text-white shadow-[0_10px_24px_-12px_rgb(11_110_79/0.9)] transition-colors hover:bg-green-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green"
            >
              <CloudUpload aria-hidden="true" className="size-5" />
              {t("me.home.cta")}
            </Link>
            <span className="text-sm text-fg-muted">{t("me.home.formats")}</span>
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-2 border-t border-border pt-4 text-sm">
            <QuietLink to="/studio" icon={<Sparkles />} testId="personal-create">
              {t("me.home.studio")}
            </QuietLink>
            <QuietLink to="/ask" icon={<MessageCircleQuestion />} testId="personal-ask">
              {t("me.home.ask")}
            </QuietLink>
          </div>
        </div>

        {next ? (
          <aside
            aria-labelledby="personal-next"
            className="flex flex-col gap-4 rounded-[24px] border border-green/20 bg-green-bg/60 p-6"
            data-testid="personal-next"
          >
            <div className="flex flex-col gap-2">
              <h2
                id="personal-next"
                className="flex items-center gap-1.5 text-sm font-bold text-green"
              >
                <Lightbulb aria-hidden="true" className="size-4" />
                {t("personal.home.next.title")}
              </h2>
              <p className="leading-relaxed text-ink">{next.body}</p>
            </div>
            <Link
              to={next.to}
              className="inline-flex h-10 items-center gap-2 self-start rounded-full border border-green/40 bg-white px-4 text-sm font-bold text-green hover:bg-green-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green"
            >
              {next.cta}
              <ArrowLeft aria-hidden="true" className="size-4 ltr:rotate-180" />
            </Link>
          </aside>
        ) : (
          <HowItWorks />
        )}
      </section>

      {/* 2. Latest ads and their results; the plan beside them. */}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card className="flex min-w-0 flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className={cn("text-lg font-bold", display)}>{t("me.home.recentTitle")}</h2>
            {list.length > 0 && (
              <Link
                to="/promotions"
                className="inline-flex items-center gap-1 rounded-sm text-sm font-medium text-green hover:underline focus-visible:outline-2 focus-visible:outline-green"
              >
                {t("personal.home.recent.all")}
                <ArrowLeft aria-hidden="true" className="size-3.5 ltr:rotate-180" />
              </Link>
            )}
          </div>
          {promos.isPending ? (
            <Skeleton className="h-56" />
          ) : promos.isError ? (
            <ErrorState title={t("errors.generic")} onRetry={() => void promos.refetch()} />
          ) : list.length === 0 ? (
            <FirstSteps />
          ) : (
            <ul
              className="-mx-2 flex flex-col divide-y divide-border"
              data-testid="personal-recent"
            >
              {recent.map((p) => {
                const r = personalResult(p);
                const card = p.current ? cards.data?.get(p.current.id) : undefined;
                const counted =
                  ["ready", "needs_fixes", "review"].includes(r.key) &&
                  card &&
                  card.violations !== null;
                const chip = (
                  <StatusChip tone={r.tone} size="sm">
                    {t(`personal.result.${r.key}` as TKey)}
                  </StatusChip>
                );
                return (
                  <li key={p.id}>
                    <Link
                      to="/promotions/$id"
                      params={{ id: p.id }}
                      className="group flex items-center gap-3 rounded-[14px] px-2 py-3 transition-colors hover:bg-sunken/60 focus-visible:outline-2 focus-visible:outline-green sm:gap-4"
                    >
                      <Thumb card={card} title={p.title} kind={p.current?.kind ?? null} />
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="truncate font-medium group-hover:text-green">
                          <bdi>{p.title}</bdi>
                        </span>
                        <span className="text-xs text-fg-muted">
                          {date(p.updated_at)}
                          {counted &&
                            ` · ${
                              card.violations! + (card.warnings ?? 0) === 0
                                ? t("personal.home.recent.clean")
                                : t("personal.home.recent.findings", {
                                    v: card.violations!,
                                    w: card.warnings ?? 0,
                                  })
                            }`}
                        </span>
                        <span className="mt-1 sm:hidden">{chip}</span>
                      </span>
                      <span className="hidden sm:block">{chip}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <aside className="flex flex-col gap-6">
          <Card className="flex flex-col gap-3" data-testid="personal-allowance">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold">{t("me.home.plan")}</h2>
              <Link
                to="/billing"
                className="text-sm font-medium text-green hover:underline focus-visible:outline-2 focus-visible:outline-green"
              >
                {t("me.home.planLink")}
              </Link>
            </div>
            {allowances.isPending ? (
              <Skeleton className="h-24" />
            ) : !allowances.data ? (
              <p className="text-sm text-fg-muted">{t("personal.allowanceUnavailable")}</p>
            ) : (
              (["analysis", "correction", "script", "ask"] as const).map((k) => {
                const a = allowances.data![k];
                return (
                  <div key={k} className="flex flex-col gap-1">
                    <div className="flex justify-between text-xs">
                      <span>{t(`personal.capability.${k}` as TKey)}</span>
                      <span className="tabular-nums text-fg-muted" dir="ltr">
                        {a.used} / {a.limit}
                      </span>
                    </div>
                    <ProgressBar
                      value={a.limit ? (a.used / a.limit) * 100 : 100}
                      label={t(`personal.capability.${k}` as TKey)}
                      tone={a.ok ? "green" : "red"}
                    />
                  </div>
                );
              })
            )}
            {workspace.is_demo && (
              <p className="text-xs leading-relaxed text-fg-muted">{t("personal.allowanceDemo")}</p>
            )}
          </Card>

          {studioDrafts.length > 0 && (
            <Card className="flex flex-col gap-1">
              <h2 className="mb-1 text-sm font-bold">{t("me.home.drafts")}</h2>
              <ul className="-mx-2 flex flex-col">
                {studioDrafts.slice(0, 3).map((d) => (
                  <li key={d.id}>
                    <Link
                      to="/studio"
                      search={{ draft: d.id }}
                      className="flex items-center gap-2.5 rounded-[12px] px-2 py-2 text-sm hover:bg-sunken focus-visible:outline-2 focus-visible:outline-green"
                    >
                      <Sparkles aria-hidden="true" className="size-4 text-green" />
                      <span className="min-w-0 flex-1 truncate">
                        <bdi>{d.brief.product.name || t("personal.untitledDraft")}</bdi>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </aside>
      </div>

      <p className="flex items-start gap-2 text-xs leading-relaxed text-fg-muted">
        <Info aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
        {t("personal.advisory")}
      </p>
    </Page>
  );
}

function QuietLink({
  to,
  icon,
  testId,
  children,
}: {
  to: string;
  icon: ReactNode;
  testId: string;
  children: ReactNode;
}) {
  return (
    <Link
      to={to}
      data-testid={testId}
      className="inline-flex items-center gap-1.5 rounded-sm font-medium text-ink hover:text-green focus-visible:outline-2 focus-visible:outline-green [&_svg]:size-4 [&_svg]:text-green"
    >
      {icon}
      {children}
    </Link>
  );
}

/** Shown beside the check when there is no pending next step: the three steps of a check, once. */
function HowItWorks() {
  const { t } = useI18n();
  return (
    <aside
      aria-labelledby="personal-how"
      className="flex flex-col gap-3 rounded-[24px] border border-border bg-sunken/50 p-6"
    >
      <h2 id="personal-how" className="text-sm font-bold text-ink">
        {t("me.home.howTitle")}
      </h2>
      <ol className="flex flex-col gap-3">
        {(["step1", "step2", "step3"] as const).map((k, i) => (
          <li key={k} className="flex items-start gap-3 text-sm leading-relaxed">
            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-green text-xs font-bold text-white">
              {i + 1}
            </span>
            <span>{t(`personal.home.empty.${k}` as TKey)}</span>
          </li>
        ))}
      </ol>
    </aside>
  );
}

/** Real preview of the version (signed thumbnail) with its duration, or an icon for its media kind. */
function Thumb({ card, title, kind }: { card?: VersionCard; title: string; kind: string | null }) {
  const { t } = useI18n();
  const Icon = kind === "image" ? ImageIcon : kind === "video" ? Film : FileText;
  return (
    <span className="relative grid h-14 w-20 shrink-0 place-items-center overflow-hidden rounded-[12px] bg-sunken text-fg-muted">
      {card?.previewUrl ? (
        <img
          src={card.previewUrl}
          alt={t("personal.home.recent.preview", { title })}
          loading="lazy"
          className="size-full object-cover"
        />
      ) : (
        <Icon aria-hidden="true" className="size-6" />
      )}
      {card?.durationSeconds ? (
        <span
          dir="ltr"
          className="absolute end-1 bottom-1 rounded bg-ink/75 px-1 text-[11px] leading-4 font-medium text-white tabular-nums"
        >
          {clock(card.durationSeconds)}
        </span>
      ) : null}
    </span>
  );
}

/** Empty state for a new user: one sentence and the primary action (the steps are beside the hero). */
function FirstSteps() {
  const { t } = useI18n();
  return (
    <div
      className="flex flex-col items-start gap-3 rounded-[16px] border border-dashed border-green/30 bg-green-bg/40 p-5"
      data-testid="personal-first-steps"
    >
      <p className="font-bold">{t("personal.home.empty.title")}</p>
      <p className="text-sm text-fg-muted">{t("personal.home.next.first")}</p>
      <Link
        to="/new"
        className="inline-flex h-10 items-center gap-2 rounded-full bg-green px-5 text-sm font-bold text-white hover:bg-green-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green"
      >
        <CloudUpload aria-hidden="true" className="size-4" />
        {t("personal.home.next.firstCta")}
      </Link>
    </div>
  );
}
