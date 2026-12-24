// The rule explorer: one search box, practical category chips, a plain status switch, an optional authority filter,
// and a calm list of rules (title, one-line explanation, authority, status). Each rule is a real link to its stable
// URL (/rules/$code), so it opens in place, in a new tab, or from a shared link the same way.
import { Link } from "@tanstack/react-router";
import { ChevronLeft, Landmark, Search, SearchX, SlidersHorizontal } from "lucide-react";
import { memo, useMemo, useState } from "react";
import {
  Badge,
  Button,
  EmptyState,
  Input,
  SegmentedControl,
  Select,
  Skeleton,
} from "@/components/ui";
import { useI18n, type TKey } from "@/i18n";
import { ruleLinkProps } from "@/lib/rules/links";
import { useAfterFirstPaint } from "@/lib/firstPaint";
import { cn } from "@/lib/utils";
import {
  CATEGORIES,
  categoryCounts,
  EMPTY_FILTER,
  statusGroup,
  type ExplorerFilter,
  type StatusGroup,
} from "./categories";
import { AUTHORITY_ORDER, type RuleView } from "./enrich";
import { StatusBadge, useLabels } from "./parts";

const PAGE = 30;
const NOT_YET: RuleView[] = [];

export function RuleExplorer({
  rules,
  list,
  filter,
  onFilter,
  selectedCode,
  sectorAuthorities,
  compact,
}: {
  /** every rule of the rulebook (for counts and the authority list) */
  rules: RuleView[];
  /** the filtered, ordered list on screen */
  list: RuleView[];
  filter: ExplorerFilter;
  onFilter: (f: ExplorerFilter) => void;
  selectedCode: string | null;
  /** organisation context: the authorities of its sector (adds a «your sector» chip) */
  sectorAuthorities?: string[];
  /** a rule is open beside the list: one column */
  compact?: boolean;
}) {
  const { t } = useI18n();
  const label = useLabels();
  const [shown, setShown] = useState(PAGE);
  const [moreFilters, setMoreFilters] = useState(filter.auth !== "all");
  const counts = useMemo(() => categoryCounts(rules), [rules]);
  const authorities = useMemo(() => {
    const present = new Set(rules.map((r) => r.authority));
    return (AUTHORITY_ORDER as readonly string[]).filter((a) => present.has(a));
  }, [rules]);
  const hasArchived = useMemo(
    () => rules.some((r) => statusGroup(r.status) === "archived"),
    [rules],
  );

  // The search box, chips and counts answer first; the rows follow in work the browser can interrupt.
  const visible = useMemo(() => list.slice(0, shown), [list, shown]);
  const rows = useAfterFirstPaint(visible, NOT_YET);

  const set = (patch: Partial<ExplorerFilter>) => {
    setShown(PAGE);
    onFilter({ ...filter, ...patch });
  };
  const filtering =
    filter.q !== "" || filter.cat !== "all" || filter.auth !== "all" || filter.status !== "all";

  const chips: { id: string; label: string; n?: number }[] = [
    { id: "all", label: t("rb.cat.all") },
    ...(sectorAuthorities && sectorAuthorities.length
      ? [{ id: "sector", label: t("rb.cat.sector") }]
      : []),
    ...CATEGORIES.filter((c) => counts.get(c.id)).map((c) => ({
      id: c.id,
      label: t(`rb.cat.${c.id}` as TKey),
      n: counts.get(c.id),
    })),
  ];
  const groups: StatusGroup[] = [
    "checked",
    "advisory",
    "reference",
    ...(hasArchived ? (["archived"] as const) : []),
  ];

  return (
    <section className="flex flex-col gap-4" aria-label={t("rb.title")}>
      <div className="flex flex-col gap-3">
        <label className="relative block">
          <span className="sr-only">{t("rb.explore.search")}</span>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute start-4 top-1/2 size-5 -translate-y-1/2 text-fg-muted"
          />
          <Input
            type="search"
            value={filter.q}
            onChange={(e) => set({ q: e.target.value })}
            placeholder={t("rb.explore.searchPlaceholder")}
            className="h-12 rounded-full ps-12 text-base"
          />
        </label>

        <nav aria-label={t("rb.explore.categories")} className="-mx-4 px-4 sm:mx-0 sm:px-0">
          <ul className="flex gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible">
            {chips.map((c) => {
              const on = filter.cat === c.id;
              return (
                <li key={c.id} className="shrink-0">
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => set({ cat: c.id })}
                    data-testid={`rb-cat-${c.id}`}
                    className={cn(
                      "inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-focus",
                      on
                        ? "border-green bg-green text-white"
                        : "border-border bg-surface text-fg hover:border-green/40 hover:bg-green-bg/50",
                    )}
                  >
                    {c.label}
                    {c.n != null && (
                      <span
                        className={cn("tabular text-xs", on ? "text-white/80" : "text-fg-muted")}
                      >
                        {c.n}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="flex flex-wrap items-center gap-2">
          <SegmentedControl
            size="sm"
            label={t("rb.explore.status")}
            value={filter.status}
            onValueChange={(v) => set({ status: v as ExplorerFilter["status"] })}
            options={[
              { value: "all", label: t("rb.group.all") },
              ...groups.map((g) => ({ value: g, label: t(`rb.group.${g}` as TKey) })),
            ]}
          />
          <Button
            size="sm"
            variant="ghost"
            icon={<SlidersHorizontal />}
            aria-expanded={moreFilters}
            onClick={() => setMoreFilters((v) => !v)}
          >
            {t("rb.explore.filters")}
          </Button>
        </div>
        {(moreFilters || filter.auth !== "all") && (
          <div className="flex max-w-sm flex-col gap-1">
            <label htmlFor="rb-authority" className="text-xs font-medium text-fg-muted">
              {t("rb.explore.authority")}
            </label>
            <Select
              id="rb-authority"
              value={filter.auth}
              onChange={(e) => set({ auth: e.target.value })}
            >
              <option value="all">{t("rb.explore.allAuthorities")}</option>
              {authorities.map((a) => (
                <option key={a} value={a}>
                  {label.authority(a)}
                </option>
              ))}
            </Select>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-fg-muted">
          <span aria-live="polite" className="tabular">
            {t("rb.explore.count", { n: list.length })}
          </span>
          {filtering && (
            <Button size="sm" variant="ghost" onClick={() => onFilter(EMPTY_FILTER)}>
              {t("rb.explore.reset")}
            </Button>
          )}
        </div>
      </div>

      {list.length === 0 ? (
        <EmptyState icon={<SearchX />} title={t("rb.explore.noResults")} />
      ) : (
        <>
          {rows === NOT_YET ? (
            <div className="flex min-h-[100dvh] flex-col gap-3" aria-busy="true">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-20 w-full rounded-lg" />
              ))}
            </div>
          ) : (
            <RuleRows rows={rows} selectedCode={selectedCode} compact={compact} />
          )}
          {list.length > shown && (
            <Button
              variant="secondary"
              className="self-center"
              onClick={() => setShown((n) => n + PAGE)}
            >
              {t("rb.explore.more", { n: Math.min(PAGE, list.length - shown) })}
            </Button>
          )}
          <p className="text-xs text-fg-muted">{t("rb.explore.browseOnly")}</p>
        </>
      )}
    </section>
  );
}

const RuleRows = memo(function RuleRows({
  rows,
  selectedCode,
  compact,
}: {
  rows: RuleView[];
  selectedCode: string | null;
  compact?: boolean;
}) {
  return (
    <ul className={cn("grid gap-2.5", !compact && "md:grid-cols-2")} data-testid="rule-results">
      {rows.map((r) => (
        <li key={r.id}>
          <RuleListItem rule={r} selected={r.code === selectedCode} />
        </li>
      ))}
    </ul>
  );
});

function RuleListItem({ rule, selected }: { rule: RuleView; selected: boolean }) {
  const label = useLabels();
  const summary = label.summary(rule);
  const link = ruleLinkProps(rule.code);
  if (!link) return null;
  return (
    <Link
      {...link}
      resetScroll={false}
      aria-current={selected ? "true" : undefined}
      data-testid={`rule-${rule.code}`}
      className={cn(
        "group flex h-full flex-col gap-2 rounded-lg border bg-surface p-4 text-start transition-colors outline-none focus-visible:ring-2 focus-visible:ring-focus",
        selected
          ? "border-green shadow-[inset_3px_0_0_var(--color-green)] rtl:shadow-[inset_-3px_0_0_var(--color-green)]"
          : "border-border hover:border-green/40",
      )}
    >
      <span className="flex items-start gap-2">
        <span className="min-w-0 flex-1 font-bold leading-snug text-fg" dir="auto">
          {label.title(rule)}
        </span>
        <ChevronLeft
          aria-hidden="true"
          className="mt-0.5 size-4 shrink-0 text-fg-muted transition-transform group-hover:-translate-x-0.5 ltr:rotate-180 ltr:group-hover:translate-x-0.5"
        />
      </span>
      {summary && (
        <span className="line-clamp-2 text-sm text-fg-muted" dir="auto">
          {summary}
        </span>
      )}
      <span className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1.5 pt-1 text-xs text-fg-muted">
        <span className="inline-flex items-center gap-1">
          <Landmark aria-hidden="true" className="size-3.5" />
          {label.authority(rule.authority)}
        </span>
        <span aria-hidden="true">·</span>
        <Badge mono variant="outline">
          {rule.code}
        </Badge>
        <StatusBadge status={rule.status} className="ms-auto" />
      </span>
    </Link>
  );
}
