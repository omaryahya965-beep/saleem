// D238: honest regulatory coverage on the public website, live from the database (authority_coverage(), granted to
// anon). The numbers are the engine's own (C3 effective status): applied, advisory (checked, never a legal verdict)
// and not yet activated. SALEEM's internal system checks are not regulatory coverage and are left out.
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useI18n, type TKey } from "@/i18n";
import { builtData } from "@/lib/prerender";
import { Container, SectionHeading } from "@/features/public/ui";
import { cta } from "@/features/public/cta";

export interface AuthorityCoverageRow {
  authority: string;
  applied: number;
  advisory: number;
  notYet: number;
}

export async function fetchAuthorityCoverage(): Promise<AuthorityCoverageRow[]> {
  const { supabase } = await import("@/lib/supabase");
  const { data, error } = await supabase.rpc("authority_coverage");
  if (error) throw new Error(error.message);
  return toCoverage(data);
}

function toCoverage(data: unknown): AuthorityCoverageRow[] {
  return (
    (data ?? []) as {
      authority: string;
      active_rules: number;
      draft_rules: number;
      advisory_rules?: number;
    }[]
  )
    .filter((r) => r.authority && r.authority !== "INTERNAL" && r.authority !== "OTHER")
    .map((r) => ({
      authority: r.authority,
      applied: Number(r.active_rules ?? 0),
      advisory: Number(r.advisory_rules ?? 0),
      notYet: Number(r.draft_rules ?? 0),
    }))
    .filter((r) => r.applied + r.advisory + r.notYet > 0)
    .sort((a, b) => b.applied + b.advisory - (a.applied + a.advisory) || b.notYet - a.notYet);
}

export function CoverageSnapshot() {
  const { t, formatNumber } = useI18n();
  const q = useQuery({
    queryKey: ["authority-coverage"],
    queryFn: fetchAuthorityCoverage,
    staleTime: 10 * 60_000,
    retry: 1,
    // The numbers in the page's HTML until the current ones arrive.
    initialData: () => {
      const rows = builtData("authority_coverage");
      return Array.isArray(rows) && rows.length ? toCoverage(rows) : undefined;
    },
    initialDataUpdatedAt: 0,
  });
  const rows = q.data ?? [];
  const sum = (k: "applied" | "advisory" | "notYet") => rows.reduce((n, r) => n + r[k], 0);
  const tiles = [
    { k: "applied" as const, hint: "web.coverage.appliedHint", dot: "bg-green" },
    { k: "advisory" as const, hint: "web.coverage.advisoryHint", dot: "bg-gold" },
    { k: "notYet" as const, hint: "web.coverage.notYetHint", dot: "bg-forest/25" },
  ];
  return (
    <section
      aria-labelledby="coverage-title"
      className="bg-cream py-20 sm:py-24"
      data-testid="home-coverage"
    >
      <Container>
        <SectionHeading
          id="coverage-title"
          eyebrow={t("web.coverage.eyebrow")}
          title={t("web.coverage.title")}
          body={t("web.coverage.body")}
        />
        {q.isError && !q.data ? (
          <p role="alert" className="mt-10 text-forest/75">
            {t("web.coverage.error")}{" "}
            <Link to="/rules" className="font-medium text-forest underline underline-offset-4">
              {t("web.coverage.more")}
            </Link>
          </p>
        ) : (
          <div className="mt-12 grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
            <ul className="grid gap-4 self-start">
              {tiles.map((s) => (
                <li
                  key={s.k}
                  className="flex items-start gap-4 rounded-2xl bg-white p-5 ring-1 ring-forest/10"
                >
                  <span
                    className={`mt-2 size-2.5 shrink-0 rounded-full ${s.dot}`}
                    aria-hidden="true"
                  />
                  <div>
                    <p className="flex items-baseline gap-2 text-forest">
                      <span className="text-3xl font-bold tabular-nums" aria-busy={q.isPending}>
                        {q.isPending ? "—" : formatNumber(sum(s.k))}
                      </span>
                      <span className="font-medium">{t(`web.coverage.${s.k}`)}</span>
                    </p>
                    <p className="mt-1 text-sm text-forest/70">{t(s.hint as TKey)}</p>
                  </div>
                </li>
              ))}
            </ul>
            <div
              // Scrolls sideways on phones: reachable with the keyboard too.
              tabIndex={0}
              role="region"
              aria-label={t("web.coverage.title")}
              className="overflow-x-auto rounded-2xl bg-white ring-1 ring-forest/10"
            >
              <table className="w-full min-w-[420px] text-sm">
                <thead className="text-start text-forest/65">
                  <tr className="border-b border-forest/10">
                    <th scope="col" className="px-4 py-3 text-start font-medium">
                      <span className="sr-only">{t("web.coverage.eyebrow")}</span>
                    </th>
                    <th scope="col" className="px-3 py-3 text-center font-medium">
                      {t("web.coverage.applied")}
                    </th>
                    <th scope="col" className="px-3 py-3 text-center font-medium">
                      {t("web.coverage.advisory")}
                    </th>
                    <th scope="col" className="px-3 py-3 text-center font-medium">
                      {t("web.coverage.notYet")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {(q.isPending ? [] : rows).map((r) => (
                    <tr key={r.authority} className="border-b border-forest/5 last:border-0">
                      <th scope="row" className="px-4 py-3 text-start font-medium text-forest">
                        {t(`rb.authority.${r.authority}` as TKey)}
                      </th>
                      <td className="px-3 py-3 text-center tabular-nums text-forest">
                        {formatNumber(r.applied)}
                      </td>
                      <td className="px-3 py-3 text-center tabular-nums text-forest">
                        {formatNumber(r.advisory)}
                      </td>
                      <td className="px-3 py-3 text-center tabular-nums text-forest/65">
                        {formatNumber(r.notYet)}
                      </td>
                    </tr>
                  ))}
                  {q.isPending &&
                    [0, 1, 2, 3].map((i) => (
                      <tr key={i} aria-hidden="true">
                        <td colSpan={4} className="px-4 py-3">
                          <div className="h-4 animate-pulse rounded bg-forest/5" />
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        <div className="mt-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="max-w-2xl text-sm text-forest/70">{t("web.coverage.notice")}</p>
          <Link to="/rules" className={cta("outline")}>
            {t("web.coverage.more")}
          </Link>
        </div>
      </Container>
    </section>
  );
}
