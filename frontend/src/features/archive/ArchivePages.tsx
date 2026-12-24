import { Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  CircleCheck,
  CloudUpload,
  FileDown,
  Film,
  FolderClock,
  Settings2,
  TriangleAlert,
  X,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Page,
  ProgressBar,
  Select,
  Skeleton,
  StatusChip,
  Switch,
  toast,
} from "@/components/ui";
import { analysisNeverStarted } from "@/features/reports/model";
import { statusOf } from "@/features/submissions/DashboardPage";
import { useUsage } from "@/features/settings/UsageMeter";
import { formatClock, useI18n } from "@/i18n";
import { useAuth } from "@/lib/api/auth";
import {
  CATEGORIES,
  PLATFORMS,
  createSubmission,
  type Platform,
  type ProductCategory,
} from "@/lib/api/data";
import { createBatch, downloadFile, errorCode, fetchBatch, fetchBatches } from "@/lib/api/features";
import { useProfile } from "@/lib/api/hooks";
import { inspectMedia, type InspectedMedia } from "@/lib/media";
import { cn } from "@/lib/utils";

type Item = {
  file: File;
  media: InspectedMedia | null;
  error: string | null;
  state: "ready" | "uploading" | "done" | "failed";
};

const surface = "rounded-[20px] border border-border bg-surface";

/**
 * /archive — «افحص مقاطعك القديمة» (CREATOR redesign, D249): part of the creator's history. One drop area for
 * already-published clips, the few settings that apply to all of them folded away, one primary action, then the
 * previous batches with their real outcome. Up to the plan's batch size.
 */
export function ArchivePage() {
  const { t, tn, lang, formatDate, formatBytes } = useI18n();
  const { user } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const usage = useUsage();
  const profile = useProfile(user?.id);
  const batches = useQuery({ queryKey: ["batches"], queryFn: fetchBatches });
  const inputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [platform, setPlatform] = useState<Platform>("snapchat");
  const [category, setCategory] = useState<ProductCategory>("other");
  const [isPaidAd, setIsPaidAd] = useState(true);
  const [hasContract, setHasContract] = useState(false);
  const [dragging, setDragging] = useState(false);
  const maxBatch = usage.data?.max_batch ?? 20;
  const display = lang === "ar" ? "font-display" : "tracking-tight";

  const addFiles = async (files: FileList | File[] | null) => {
    if (!files) return;
    const list = [...files].slice(0, Math.max(0, maxBatch - items.length));
    const inspected = await Promise.all(
      list.map(async (file): Promise<Item> => {
        const res = await inspectMedia(file, "video");
        return res.ok
          ? { file, media: res.media, error: null, state: "ready" }
          : {
              file,
              media: null,
              error:
                res.error.code === "duration"
                  ? t("dropzone.errorDuration", { duration: formatClock(res.error.seconds) })
                  : res.error.code === "size"
                    ? t("dropzone.errorSize", { size: formatBytes(res.error.bytes) })
                    : t("dropzone.errorType"),
              state: "failed",
            };
      }),
    );
    setItems((xs) => [...xs, ...inspected]);
  };

  const run = useMutation({
    mutationFn: async () => {
      const batch = await createBatch(
        name.trim() || t("archive.defaultName", { date: formatDate(new Date()) }),
      );
      for (let i = 0; i < items.length; i++) {
        const it = items[i]!;
        if (!it.media) continue;
        setItems((xs) => xs.map((x, j) => (j === i ? { ...x, state: "uploading" } : x)));
        try {
          const poster = it.media.previewUrl
            ? await fetch(it.media.previewUrl).then((r) => r.blob())
            : null;
          await createSubmission({
            userId: user!.id,
            kind: "video",
            file: it.file,
            poster,
            durationSeconds: it.media.duration,
            textContent: "",
            caption: "",
            title: it.file.name.replace(/\.[^.]+$/, ""),
            platform,
            productCategory: category,
            isPaidAd,
            hasWrittenContract: hasContract,
            aiUsed: false,
            licenseNo: profile.data?.mawthooq_license_no ?? "",
            parentId: null,
            batchId: batch.id,
          });
          setItems((xs) => xs.map((x, j) => (j === i ? { ...x, state: "done" } : x)));
        } catch (e) {
          const code = errorCode(e);
          setItems((xs) =>
            xs.map((x, j) =>
              j === i
                ? {
                    ...x,
                    state: "failed",
                    error: t(`quota.${code}` as never) || t("errors.generic"),
                  }
                : x,
            ),
          );
          if (code === "quota_exceeded") break;
        }
      }
      return batch.id;
    },
    onSuccess: (id) => {
      void qc.invalidateQueries({ queryKey: ["batches"] });
      void qc.invalidateQueries({ queryKey: ["usage"] });
      void navigate({ to: "/archive/$id", params: { id } });
    },
    onError: () => toast.error(t("errors.generic")),
  });

  const valid = items.filter((i) => i.media).length;
  const done = items.filter((i) => i.state === "done").length;
  const full = items.length >= maxBatch;

  return (
    <Page className="flex flex-col gap-8">
      <header className="flex flex-col gap-1.5">
        <Link
          to="/promotions"
          className="inline-flex items-center gap-1 self-start rounded-sm text-sm font-medium text-green hover:underline focus-visible:outline-2 focus-visible:outline-green"
        >
          {t("me.history.title")}
        </Link>
        <h1 className={cn("text-3xl font-bold text-ink", display)}>
          {t("me.history.archiveTitle")}
        </h1>
        <p className="max-w-2xl text-fg-muted">{t("me.archive.body")}</p>
      </header>

      <section
        className={cn(surface, "flex flex-col gap-5 p-5 sm:p-7")}
        aria-label={t("archive.newTitle")}
      >
        <input
          ref={inputRef}
          type="file"
          accept="video/mp4,video/quicktime,video/webm"
          multiple
          className="sr-only"
          onChange={(e) => void addFiles(e.target.files)}
        />
        <button
          type="button"
          disabled={full || run.isPending}
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (!full && !run.isPending) void addFiles([...e.dataTransfer.files]);
          }}
          className={cn(
            "flex flex-col items-center gap-3 rounded-[18px] border-2 border-dashed px-6 py-10 text-center transition-colors focus-visible:outline-2 focus-visible:outline-green disabled:cursor-not-allowed disabled:opacity-60",
            dragging
              ? "border-green bg-green-bg/60"
              : "border-border-strong/60 hover:border-green/60 hover:bg-green-bg/30",
          )}
          data-testid="archive-drop"
        >
          <span className="grid size-14 place-items-center rounded-full bg-green-bg text-green">
            <CloudUpload aria-hidden="true" className="size-6" />
          </span>
          <span className="text-lg font-bold text-ink">{t("me.archive.drop")}</span>
          <span className="text-sm text-fg-muted">
            {t("me.archive.dropHint", { max: maxBatch })}
          </span>
        </button>

        {items.length > 0 && (
          <ul className="flex flex-col divide-y divide-border rounded-[16px] border border-border">
            {items.map((it, i) => (
              <li key={i} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <Film aria-hidden="true" className="size-4 shrink-0 text-fg-muted" />
                <span dir="auto" className="min-w-0 flex-1 truncate">
                  {it.file.name}
                </span>
                {it.media?.duration != null && (
                  <span className="tabular text-fg-muted">{formatClock(it.media.duration)}</span>
                )}
                {it.error ? (
                  <span className="text-red">{it.error}</span>
                ) : (
                  <StatusChip
                    size="sm"
                    tone={
                      it.state === "done"
                        ? "ready"
                        : it.state === "uploading"
                          ? "processing"
                          : "neutral"
                    }
                  >
                    {t(`archive.state.${it.state}` as never)}
                  </StatusChip>
                )}
                {!run.isPending && it.state !== "done" && (
                  <button
                    type="button"
                    aria-label={`${t("me.archive.remove")}: ${it.file.name}`}
                    onClick={() => setItems((xs) => xs.filter((_, j) => j !== i))}
                    className="grid size-7 place-items-center rounded-full text-fg-muted hover:bg-sunken hover:text-ink"
                  >
                    <X aria-hidden="true" className="size-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}

        <details className="group rounded-[16px] bg-sunken/60 px-4 py-3">
          <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-medium text-ink [&::-webkit-details-marker]:hidden">
            <Settings2 aria-hidden="true" className="size-4 text-green" />
            {t("me.archive.settings")}
            <span className="text-fg-muted">
              · {t(`platforms.${platform}`)} · {t(`categories.${category}`)}
              {isPaidAd ? ` · ${t("me.archive.paid")}` : ""}
            </span>
          </summary>
          <div className="mt-4 flex flex-col gap-4">
            <Field label={t("archive.name")} optional optionalLabel={t("common.optional")}>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t("archive.namePlaceholder")}
                dir="auto"
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("newCheck.platform")}>
                <Select value={platform} onChange={(e) => setPlatform(e.target.value as Platform)}>
                  {PLATFORMS.map((p) => (
                    <option key={p} value={p}>
                      {t(`platforms.${p}`)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={t("newCheck.category")}>
                <Select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ProductCategory)}
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {t(`categories.${c}`)}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <div className="divide-y divide-border rounded-[14px] border border-border bg-surface px-4">
              <Switch
                checked={isPaidAd}
                onCheckedChange={setIsPaidAd}
                label={t("archive.allPaid")}
                hint={t("archive.allPaidHint")}
              />
              <Switch
                checked={hasContract}
                onCheckedChange={setHasContract}
                label={t("newCheck.contract")}
                disabled={!isPaidAd}
              />
            </div>
          </div>
        </details>

        {run.isPending && (
          <ProgressBar value={(done / Math.max(1, valid)) * 100} label={t("archive.progress")} />
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button
            size="lg"
            icon={<FolderClock />}
            disabled={!valid}
            loading={run.isPending}
            onClick={() => run.mutate()}
            data-testid="archive-start"
          >
            {valid ? t("archive.start", { n: valid }) : t("me.archive.startEmpty")}
          </Button>
          <span className="tabular text-sm text-fg-muted">
            {t("archive.count", { n: items.length, max: maxBatch })}
          </span>
        </div>
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="archive-history">
        <h2 id="archive-history" className={cn("px-1 text-xl font-bold", display)}>
          {t("archive.history")}
        </h2>
        {batches.isError ? (
          <ErrorState
            title={t("archive.loadError")}
            retryLabel={t("common.retry")}
            onRetry={() => void batches.refetch()}
          />
        ) : batches.isPending ? (
          <Skeleton className="h-24 w-full rounded-[20px]" />
        ) : batches.data.length === 0 ? (
          <EmptyState
            icon={<FolderClock />}
            title={t("archive.emptyTitle")}
            body={t("me.archive.emptyBody")}
          />
        ) : (
          <ul className={cn(surface, "flex flex-col divide-y divide-border overflow-hidden")}>
            {batches.data.map((b) => {
              const flagged = b.submissions.filter(
                (s) => s.overall_status === "needs_fixes",
              ).length;
              return (
                <li key={b.id}>
                  <Link
                    to="/archive/$id"
                    params={{ id: b.id }}
                    className="flex items-center gap-4 px-5 py-4 hover:bg-sunken/60 focus-visible:outline-2 focus-visible:outline-green"
                  >
                    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-sunken text-ink">
                      <FolderClock aria-hidden="true" className="size-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span dir="auto" className="block truncate font-bold text-ink">
                        {b.name}
                      </span>
                      <span className="text-sm text-fg-muted">
                        {formatDate(b.created_at)} · {tn("count.checks", b.submissions.length)}
                      </span>
                    </span>
                    {flagged > 0 ? (
                      <StatusChip tone="violation" size="sm">
                        {t("archive.flaggedShort", { n: flagged })}
                      </StatusChip>
                    ) : (
                      <StatusChip tone="ready" size="sm">
                        {t("archive.clean")}
                      </StatusChip>
                    )}
                    <ArrowLeft aria-hidden="true" className="size-4 text-fg-muted ltr:rotate-180" />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </Page>
  );
}

/** Being checked now: neither finished nor merely saved without a check. */
const running = (s: Parameters<typeof analysisNeverStarted>[0]) =>
  !["done", "failed"].includes(s.status) && !analysisNeverStarted(s, Date.now(), false);

/** /archive/$id — the outcome of one batch in a sentence, then each clip with its result and rules; CSV export. */
export function ArchiveBatchPage({ id }: { id: string }) {
  const { t, tn, lang, formatDate } = useI18n();
  const q = useQuery({
    queryKey: ["batch", id],
    queryFn: () => fetchBatch(id),
    // A clip nobody started checking is looked at less often: somebody may start it elsewhere.
    refetchInterval: (s) => {
      const items = s.state.data?.items ?? [];
      if (items.some(running)) return 4000;
      return items.some((i) => i.status === "queued") ? 10_000 : false;
    },
    // «Being checked» also ends with time, and an answer that did not change would not draw the page again.
    notifyOnChangeProps: "all",
  });

  const rows = useMemo(() => {
    return (q.data?.items ?? []).map((s) => {
      const latest = [...s.analysis_runs].sort((a, b) =>
        b.started_at.localeCompare(a.started_at),
      )[0];
      const fs = s.findings.filter((f) => f.run_id === latest?.id);
      return {
        s,
        violations: fs.filter((f) => f.severity === "violation").length,
        warnings: fs.filter((f) => f.severity === "warning").length,
        rules: [...new Set(fs.map((f) => f.rule_code))].sort(),
      };
    });
  }, [q.data]);

  if (q.isPending)
    return (
      <Page>
        <Skeleton className="h-48 w-full rounded-[20px]" />
      </Page>
    );
  if (q.isError)
    return (
      <Page narrow>
        <ErrorState
          page
          title={t("archive.loadError")}
          retryLabel={t("common.retry")}
          onRetry={() => void q.refetch()}
        />
      </Page>
    );

  const flagged = rows.filter((r) => r.s.overall_status === "needs_fixes").length;
  const pending = rows.filter((r) => running(r.s)).length;
  const mawthooq = rows.filter(
    (r) => r.rules.some((c) => c.startsWith("MAW-")) && r.violations > 0,
  ).length;
  const display = lang === "ar" ? "font-display" : "tracking-tight";

  const exportCsv = () => {
    const header = [
      "title",
      "platform",
      "created_at",
      "status",
      "violations",
      "warnings",
      "rules",
      "report_url",
    ];
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const lines = rows.map((r) =>
      [
        r.s.title ?? "",
        r.s.platform,
        r.s.created_at,
        r.s.status === "done" ? (r.s.overall_status ?? "") : r.s.status,
        r.violations,
        r.warnings,
        r.rules.join(" "),
        `${window.location.origin}/checks/${r.s.id}`,
      ]
        .map(esc)
        .join(","),
    );
    downloadFile(
      `saleem-archive-${id.slice(0, 8)}.csv`,
      "﻿" + [header.join(","), ...lines].join("\r\n"),
      "text/csv;charset=utf-8",
    );
  };

  return (
    <Page className="flex flex-col gap-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1.5">
          <Link
            to="/archive"
            className="self-start rounded-sm text-sm font-medium text-green hover:underline focus-visible:outline-2 focus-visible:outline-green"
          >
            {t("me.history.archiveTitle")}
          </Link>
          <h1 className={cn("text-3xl font-bold text-ink", display)} dir="auto">
            {q.data.batch.name}
          </h1>
          <p className="text-fg-muted">
            {formatDate(q.data.batch.created_at)} · {tn("count.checks", rows.length)}
          </p>
        </div>
        <Button variant="secondary" icon={<FileDown />} onClick={exportCsv}>
          {t("archive.csv")}
        </Button>
      </header>

      <section
        className={cn(
          "flex items-start gap-4 rounded-[20px] border p-5 sm:p-6",
          flagged ? "border-red/20 bg-red-bg" : "border-green/20 bg-green-bg",
        )}
      >
        <span
          className={cn(
            "grid size-11 shrink-0 place-items-center rounded-full",
            flagged ? "bg-red/10 text-red" : "bg-green/10 text-green",
          )}
        >
          {flagged ? (
            <TriangleAlert aria-hidden="true" className="size-5" />
          ) : (
            <CircleCheck aria-hidden="true" className="size-5" />
          )}
        </span>
        <div className="flex flex-col gap-1">
          <p className="text-xl font-bold text-ink">
            {flagged
              ? t("archive.summaryFlagged", { clips: tn("count.checks", flagged) })
              : t("archive.summaryClean")}
          </p>
          {(mawthooq > 0 || pending > 0) && (
            <p className="text-fg-muted">
              {mawthooq > 0 && (
                <>{t("archive.mawthooqNote", { clips: tn("count.checks", mawthooq) })} </>
              )}
              {pending > 0 && t("archive.pending", { n: pending })}
            </p>
          )}
        </div>
      </section>

      <ul className={cn(surface, "flex flex-col divide-y divide-border overflow-hidden")}>
        {rows.map((r) => {
          const st = statusOf(r.s);
          return (
            <li key={r.s.id}>
              <Link
                to="/checks/$id"
                params={{ id: r.s.id }}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5 hover:bg-sunken/60 focus-visible:outline-2 focus-visible:outline-green"
              >
                <Film aria-hidden="true" className="size-4 shrink-0 text-fg-muted" />
                <span dir="auto" className="min-w-0 flex-1 truncate font-medium text-ink">
                  {r.s.title}
                </span>
                {r.rules.length > 0 && (
                  <span className="flex flex-wrap gap-1">
                    {r.rules.map((c) => (
                      <Badge key={c} mono>
                        {c}
                      </Badge>
                    ))}
                  </span>
                )}
                <StatusChip tone={st.tone} size="sm">
                  {t(st.key)}
                </StatusChip>
                <ArrowLeft aria-hidden="true" className="size-4 text-fg-muted ltr:rotate-180" />
              </Link>
            </li>
          );
        })}
      </ul>
      <p className="text-xs leading-relaxed text-fg-muted">{t("brand.disclaimer")}</p>
    </Page>
  );
}
