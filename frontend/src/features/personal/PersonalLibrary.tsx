import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, ArrowLeft, CloudUpload, FolderClock, Search, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { EmptyState, ErrorState, Input, Page, Skeleton, toast } from "@/components/ui";
import { useI18n, type TKey } from "@/i18n";
import { listPromotions, type PromotionListItem } from "@/lib/api/promotions";
import { archivePromotion } from "@/lib/api/review";
import { fetchVersionCards } from "@/lib/api/personal";
import { cn } from "@/lib/utils";
import {
  AdActionButton,
  AdThumb,
  ResultChip,
  findingsLine,
  personalResult,
  useRecheck,
} from "./creator";

type Filter = "all" | "needs_fixes" | "ready" | "pending" | "archived";
const FILTERS: Filter[] = ["all", "needs_fixes", "ready", "pending", "archived"];

function matches(p: PromotionListItem, f: Filter): boolean {
  const archived = p.review_status === "archived";
  if (f === "archived") return archived;
  if (archived) return false;
  const r = personalResult(p).key;
  if (f === "needs_fixes") return r === "needs_fixes" || r === "review";
  if (f === "ready") return r === "ready";
  if (f === "pending")
    return r === "none" || r === "unchecked" || r === "running" || r === "failed";
  return true;
}

/**
 * «إعلاناتي» — the creator's history (CREATOR redesign, D249): every own advertisement (RLS: owner only, org_id is
 * null) as one readable list. Each row shows a real preview, the result in words, the latest findings count, and the
 * one action that moves it forward (fix, re-check, follow, open). Filters carry real counts. Archiving stays, as a
 * quiet secondary action. The past-clips audit (/archive) is offered at the end as part of the same history.
 */
export function PersonalLibrary() {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const recheck = useRecheck();
  const list = useQuery({
    queryKey: ["personal", "promotions"],
    queryFn: () => listPromotions({ personal: true }),
    // Follow a running check until it finishes (an in-place re-check starts one).
    refetchInterval: (q) =>
      q.state.data?.some((p) => personalResult(p).key === "running") ? 5000 : false,
  });
  const archive = useMutation({
    mutationFn: (id: string) => archivePromotion(id, t("library.archiveReason")),
    onSuccess: () => {
      toast.success(t("library.archived"));
      void qc.invalidateQueries({ queryKey: ["personal"] });
    },
    onError: () => toast.error(t("errors.generic")),
  });

  const all = list.data ?? [];
  const counts = useMemo(
    () => Object.fromEntries(FILTERS.map((f) => [f, all.filter((p) => matches(p, f)).length])),
    [all],
  ) as Record<Filter, number>;
  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    return all.filter((p) => matches(p, filter) && (!term || p.title.toLowerCase().includes(term)));
  }, [all, filter, q]);
  const ids = shown
    .slice(0, 40)
    .map((p) => p.current?.id)
    .filter((x): x is string => Boolean(x));
  const cards = useQuery({
    queryKey: ["personal", "version-cards", ids, shown.map((p) => p.current?.status)],
    queryFn: () => fetchVersionCards(ids),
    enabled: ids.length > 0,
  });
  const date = (s: string) =>
    new Date(s).toLocaleDateString(lang === "ar" ? "ar-SA-u-nu-latn" : "en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  const display = lang === "ar" ? "font-display" : "tracking-tight";

  return (
    <Page className="flex flex-col gap-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1.5">
          <h1 className={cn("text-3xl font-bold text-ink", display)}>{t("me.history.title")}</h1>
          <p className="max-w-xl text-fg-muted">{t("me.history.body")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/studio"
            className="inline-flex h-11 items-center gap-2 rounded-full border border-border-strong bg-surface px-5 text-sm font-medium text-ink hover:bg-sunken focus-visible:outline-2 focus-visible:outline-green"
          >
            <Sparkles aria-hidden="true" className="size-4 text-green" />
            {t("me.home.studio")}
          </Link>
          <Link
            to="/new"
            className="inline-flex h-11 items-center gap-2 rounded-full bg-green px-5 text-sm font-bold text-white hover:bg-green-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green"
          >
            <CloudUpload aria-hidden="true" className="size-4" />
            {t("me.home.cta")}
          </Link>
        </div>
      </header>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div
          role="group"
          aria-label={t("library.filter")}
          className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:mx-0 lg:px-0"
        >
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              data-testid={`history-filter-${f}`}
              className={cn(
                "inline-flex h-9 shrink-0 items-center gap-2 rounded-full border px-3.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-green",
                filter === f
                  ? "border-ink bg-ink text-paper"
                  : "border-border bg-surface text-fg hover:border-border-strong",
              )}
            >
              {t(`me.history.f.${f}` as TKey)}
              {list.data && (
                <span
                  className={cn(
                    "min-w-5 rounded-full px-1.5 text-xs tabular-nums",
                    filter === f ? "bg-white/15" : "bg-sunken text-fg-muted",
                  )}
                >
                  {counts[f]}
                </span>
              )}
            </button>
          ))}
        </div>
        <label className="relative block w-full lg:max-w-xs">
          <span className="sr-only">{t("library.search")}</span>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 size-4 -translate-y-1/2 text-fg-muted ltr:left-3 rtl:right-3"
          />
          <Input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("library.search")}
            className="ps-9"
            dir="auto"
          />
        </label>
      </div>

      {list.isPending ? (
        <Skeleton className="h-72 rounded-[20px]" />
      ) : list.isError ? (
        <ErrorState title={t("errors.generic")} onRetry={() => void list.refetch()} />
      ) : shown.length === 0 ? (
        <EmptyState
          icon={all.length ? <Search /> : <CloudUpload />}
          title={all.length ? t("library.empty") : t("personal.home.empty.title")}
          body={all.length ? t("me.history.noMatch") : t("me.home.emptyBody")}
          action={
            all.length ? undefined : (
              <Link
                to="/new"
                className="inline-flex h-11 items-center gap-2 rounded-full bg-green px-5 text-sm font-bold text-white hover:bg-green-hover"
              >
                {t("personal.home.next.firstCta")}
              </Link>
            )
          }
        />
      ) : (
        <ul
          className="flex flex-col divide-y divide-border overflow-hidden rounded-[20px] border border-border bg-surface"
          data-testid="personal-library"
        >
          {shown.map((p) => {
            const r = personalResult(p);
            const archived = p.review_status === "archived";
            const card = p.current ? cards.data?.get(p.current.id) : undefined;
            const line = findingsLine(card, r.key, t);
            return (
              <li
                key={p.id}
                className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:gap-4 sm:px-4"
              >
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
                      <ResultChip promotion={p} archived={archived} />
                      <span>
                        {t("personal.version", { n: p.current?.version_no ?? 1 })} ·{" "}
                        {p.current ? t(`kinds.${p.current.kind}` as TKey) : "—"} ·{" "}
                        {date(p.updated_at)}
                      </span>
                      {line && !archived && <span>· {line}</span>}
                    </span>
                  </span>
                </Link>
                <div className="flex items-center gap-1 ps-[84px] sm:ps-0">
                  {!archived && <AdActionButton promotion={p} recheck={recheck} />}
                  {!archived && (
                    <button
                      type="button"
                      title={t("library.archive")}
                      aria-label={`${t("library.archive")}: ${p.title}`}
                      disabled={archive.isPending && archive.variables === p.id}
                      onClick={() => {
                        if (window.confirm(t("library.archiveConfirm"))) archive.mutate(p.id);
                      }}
                      className="grid size-9 shrink-0 place-items-center rounded-full text-fg-muted hover:bg-sunken hover:text-ink focus-visible:outline-2 focus-visible:outline-green disabled:opacity-50"
                    >
                      <Archive aria-hidden="true" className="size-4" />
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Link
        to="/archive"
        className="group flex items-center gap-4 rounded-[20px] border border-dashed border-border-strong/70 p-5 transition-colors hover:border-green/50 hover:bg-green-bg/30 focus-visible:outline-2 focus-visible:outline-green"
        data-testid="history-archive-link"
      >
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-sunken text-ink">
          <FolderClock aria-hidden="true" className="size-5" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="font-bold text-ink group-hover:text-green">
            {t("me.history.archiveTitle")}
          </span>
          <span className="text-sm text-fg-muted">{t("me.history.archiveBody")}</span>
        </span>
        <ArrowLeft aria-hidden="true" className="size-4 shrink-0 text-fg-muted ltr:rotate-180" />
      </Link>
    </Page>
  );
}
