// Results page (FLOW redesign, D249). Reads top to bottom as the answers a user needs, in this order:
//   1. the overall result (verdict), 2. are there issues (counts in the verdict), 3. the most important issues first,
//   4. where each appeared (quote, time, frame, page; the ad itself sits beside the list and highlights it),
//   5. which rule (authority, short name, link to the exact rule), 6. what to do next (per issue and for the ad).
// Honesty (D240) stays, light and secondary: a one-line notice when the result is incomplete, advisory and evidence
// marks on each issue, and a collapsed «what was checked» section. No regulatory coverage table, no rule tables.
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Link } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  CircleCheck,
  CircleX,
  FileCheck2,
  FlaskConical,
  Info,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Share2,
  Trash2,
  TriangleAlert,
  Upload,
  Wand2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { MobileActionBar } from "@/components/layout/MobileActionBar";
import { Badge, Button, Dialog, IconButton, Page, StatusChip, toast } from "@/components/ui";
import { formatClock, useI18n } from "@/i18n";
import { useAuth } from "@/lib/api/auth";
import { deleteMedia, type ReportBundle } from "@/lib/api/data";
import { qk, useRulebook } from "@/lib/api/hooks";
import { rerunSubmission } from "@/lib/api/features";
import { ShareDialog } from "@/features/share/SharePages";
import { cn } from "@/lib/utils";
import { MediaPanel, TranscriptPanel, TranscriptStatusNote } from "./MediaPanel";
import { isTestModeRun, transcriptionView } from "./transcription";
import {
  countBySeverity,
  diffFindings,
  ruleOutcomeCounts,
  sortIssues,
  toIssueViews,
} from "./model";
import { HonestyNotice, RuleOutcomes } from "./RuleOutcomes";
import { IssueList } from "./IssueList";
import { groupFindings } from "./grouping";
import { canChangeAd, type WorkspaceContext } from "./workspace";

type Tone = "violation" | "warning" | "ready";

export function Disclaimer({ className }: { className?: string }) {
  const { t } = useI18n();
  return (
    <p className={cn("flex items-start gap-2 text-xs text-fg-muted", className)}>
      <Info aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
      <span>
        {t("brand.disclaimer")} {t("promo.advisory")} {t("report.illustrativeNote")}
      </span>
    </p>
  );
}

function Verdict({
  tone,
  status,
  summary,
  counts,
  meta,
  actions,
}: {
  tone: Tone;
  status: string;
  summary: string;
  counts: { violations: number; warnings: number; passed: number | null };
  meta: ReactNode;
  actions?: ReactNode;
}) {
  const { t, tn, lang } = useI18n();
  const Icon = tone === "ready" ? CircleCheck : tone === "warning" ? TriangleAlert : CircleX;
  return (
    <section
      aria-labelledby="report-status"
      data-testid="result-summary"
      data-tone={tone}
      className={cn(
        "relative overflow-hidden rounded-lg border bg-surface",
        tone === "violation" && "border-red/25",
        tone === "warning" && "border-amber/30",
        tone === "ready" && "border-green/25",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "absolute inset-x-0 top-0 h-1",
          tone === "violation" && "bg-red",
          tone === "warning" && "bg-amber",
          tone === "ready" && "bg-green",
        )}
      />
      <div className="flex flex-col gap-5 p-5 sm:p-7 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 gap-4 sm:gap-5">
          <span
            className={cn(
              "grid size-12 shrink-0 place-items-center rounded-full sm:size-16 [&_svg]:size-6 sm:[&_svg]:size-8",
              tone === "violation" && "bg-red-bg text-red",
              tone === "warning" && "bg-amber-bg text-amber-text",
              tone === "ready" && "bg-green-bg text-green",
            )}
          >
            <Icon aria-hidden="true" />
          </span>
          <div className="flex min-w-0 flex-col gap-1.5">
            <p className="text-xs font-medium tracking-wide text-fg-muted">
              {t("flow.verdict.eyebrow")}
            </p>
            <h1
              id="report-status"
              className={cn(
                "text-2xl leading-tight font-bold text-fg sm:text-3xl",
                lang === "ar" ? "font-display" : "tracking-tight",
              )}
            >
              {t(`flow.verdict.${status}` as "flow.verdict.ready")}
            </h1>
            <p className="text-base text-fg-muted">{summary}</p>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {counts.violations > 0 && (
                <StatusChip tone="violation" size="sm">
                  {tn("count.violations", counts.violations)}
                </StatusChip>
              )}
              {counts.warnings > 0 && (
                <StatusChip tone="warning" size="sm">
                  {tn("count.warnings", counts.warnings)}
                </StatusChip>
              )}
              {counts.passed !== null && counts.passed > 0 && (
                <StatusChip tone="ready" size="sm">
                  {t("flow.verdict.passed", { n: counts.passed })}
                </StatusChip>
              )}
            </div>
          </div>
        </div>
        {actions && <div className="hidden shrink-0 flex-wrap gap-2 md:flex">{actions}</div>}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border bg-sunken/50 px-5 py-2.5 text-xs text-fg-muted sm:px-7">
        {meta}
      </div>
    </section>
  );
}

function ReadyComparison({ bundle }: { bundle: ReportBundle }) {
  const { t, tn, lang, formatDate } = useI18n();
  const { parent, parentFindings, findings, rules } = bundle;
  if (!parent) return null;
  const { fixed, stillOpen } = diffFindings(parentFindings, findings);
  const fixedViews = toIssueViews(fixed, rules, lang);
  const parentCounts = countBySeverity(parentFindings);
  const parentTone: Tone =
    parent.overall_status === "ready"
      ? "ready"
      : parent.overall_status === "review"
        ? "warning"
        : "violation";
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-5">
      <div>
        <h2 className="text-lg font-bold">{t("report.fixedHeading")}</h2>
        <p className="text-sm text-fg-muted">
          {t("report.fixedBody", { date: formatDate(parent.analyzed_at ?? parent.created_at) })}
        </p>
      </div>
      {fixedViews.length === 0 ? (
        <p className="text-sm text-fg-muted">{t("report.fixedEmpty")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {fixedViews.map((f) => (
            <li key={f.id} className="flex items-start gap-2.5 text-sm">
              <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-green" />
              <span className="min-w-0">
                <span className="font-medium text-fg">{f.ruleTitle}</span>
                <span className="block text-fg-muted line-through decoration-fg-muted/50">
                  {f.title}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {stillOpen.length > 0 && (
        <p className="text-sm text-amber-text">
          {t("report.stillOpen")}: {[...new Set(stillOpen.map((f) => f.rule_code))].join("، ")}
        </p>
      )}
      <Link
        to="/checks/$id"
        params={{ id: parent.id }}
        className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md bg-sunken px-4 py-3 text-sm hover:bg-line/40"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-xs text-fg-muted">{t("report.previousVersion")}</span>
          <span className="font-medium text-fg">{parent.title}</span>
        </span>
        <StatusChip tone={parentTone} size="sm">
          {tn("count.violations", parentCounts.violations)}
        </StatusChip>
        <span className="inline-flex items-center gap-1 font-medium text-green">
          {t("report.openPrevious")}
          <ArrowLeft aria-hidden="true" className="size-4 ltr:rotate-180" />
        </span>
      </Link>
    </section>
  );
}

/** What to do next, for whoever may change the advertisement. */
function NextSteps({
  bundle,
  hasIssues,
  org,
  standaloneOwner,
}: {
  bundle: ReportBundle;
  hasIssues: boolean;
  org: boolean;
  standaloneOwner: boolean;
}) {
  const { t } = useI18n();
  const sub = bundle.submission;
  const promotionId = sub.promotion_id;
  const items: { key: string; title: string; body: string; action: ReactNode }[] = [];
  if (hasIssues && promotionId)
    items.push({
      key: "fix",
      title: t("flow.next.fixTitle"),
      body: t("flow.next.fixBody"),
      action: (
        <Button asChild data-testid="next-fix">
          <Link to="/promotions/$id/fix" params={{ id: promotionId }}>
            <Wand2 aria-hidden="true" />
            {t("flow.next.fix")}
          </Link>
        </Button>
      ),
    });
  items.push({
    key: "upload",
    title: hasIssues ? t("flow.next.uploadTitle") : t("flow.next.newVersionTitle"),
    body: hasIssues ? t("flow.next.uploadBody") : t("flow.next.newVersionBody"),
    action: (
      <Button asChild variant={hasIssues && promotionId ? "secondary" : "primary"}>
        <Link
          to="/new"
          search={promotionId ? { promotion: promotionId } : { parent: sub.id }}
          data-testid="next-upload"
        >
          <Upload aria-hidden="true" />
          {hasIssues ? t("report.uploadFixed") : t("flow.next.newVersion")}
        </Link>
      </Button>
    ),
  });
  if (org)
    items.push({
      key: "review",
      title: t("flow.next.reviewTitle"),
      body: t("flow.next.reviewBody"),
      action: (
        <Button variant="secondary" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>
          {t("flow.next.review")}
        </Button>
      ),
    });
  if (standaloneOwner)
    items.push({
      key: "log",
      title: t("flow.next.logTitle"),
      body: t("flow.next.logBody"),
      action: (
        <Button asChild variant="secondary">
          <Link to="/checks/$id/log" params={{ id: sub.id }}>
            <FileCheck2 aria-hidden="true" />
            {t("report.complianceLog")}
          </Link>
        </Button>
      ),
    });
  return (
    <section
      aria-labelledby="next-steps"
      data-testid="next-steps"
      className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-5"
    >
      <h2 id="next-steps" className="text-lg font-bold">
        {t("flow.next.title")}
      </h2>
      <ol className="flex flex-col divide-y divide-border">
        {items.map((it, i) => (
          <li
            key={it.key}
            className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center"
          >
            <span className="tabular grid size-7 shrink-0 place-items-center rounded-full bg-sunken text-sm font-bold text-fg">
              {i + 1}
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="font-medium text-fg">{it.title}</span>
              <span className="text-sm text-fg-muted">{it.body}</span>
            </span>
            <span className="shrink-0">{it.action}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function ReportView({
  bundle,
  startAt,
  workspace,
}: {
  bundle: ReportBundle;
  startAt?: number;
  /** Inside the advertisement page: no page-level CTAs (the page header has them), review answers on the issues. */
  workspace?: WorkspaceContext | null;
}) {
  const { t, tn, lang, formatDate } = useI18n();
  const { user } = useAuth();
  const qc = useQueryClient();
  const { submission: sub, findings, run, transcript, rules } = bundle;
  const videoRef = useRef<HTMLVideoElement>(null);
  const [time, setTime] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const currentVersion = useRulebook().data?.version?.version_label;
  const ruleVersion =
    (run as { rulebook_version_id?: string | null } | null)?.rulebook_version_id ?? null;
  const rerun = useMutation({
    mutationFn: () => rerunSubmission(sub.id),
    onSuccess: () => toast.success(t("report.rerunDone")),
    onError: () => toast.error(t("errors.generic")),
    // Also after an error: the check may be back in the queue already.
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: qk.submission(sub.id) });
      void qc.invalidateQueries({ queryKey: qk.report(sub.id) });
    },
  });

  const issues = useMemo(
    () =>
      sortIssues(
        toIssueViews(findings, rules, lang, bundle.frameUrls, {
          rulesById: bundle.rulesById,
          sources: bundle.sources,
          previousVersionNo: sub.version_no ? sub.version_no - 1 : null,
        }),
      ),
    [findings, rules, lang, bundle.frameUrls, bundle.rulesById, bundle.sources, sub.version_no],
  );
  const groups = useMemo(() => groupFindings(findings), [findings]);
  const gViolations = groups.filter((g) => g.severity === "violation").length;
  const gWarnings = groups.length - gViolations;
  const outcome = ruleOutcomeCounts(bundle.ruleChecks);
  const status = sub.overall_status ?? "ready";
  const tone: Tone = status === "ready" ? "ready" : status === "review" ? "warning" : "violation";
  const isOwner = Boolean(user && sub.user_id === user.id && !sub.is_demo);
  const changer = canChangeAd(workspace ?? null, isOwner);
  const org = Boolean(workspace?.promotion.org_id);
  const checklist = bundle.ruleChecks.filter((c) => c.reason_code === "reviewer_checklist");

  const duration = useMemo(() => {
    const fromFindings = Math.max(0, ...findings.map((f) => Number(f.t_end ?? f.t_start ?? 0)));
    const fromTranscript = Math.max(0, ...transcript.map((s) => s.end));
    return Number(sub.duration_seconds) || Math.max(fromFindings, fromTranscript);
  }, [sub.duration_seconds, findings, transcript]);

  const seek = useCallback((tt: number) => {
    setTime(tt);
    if (videoRef.current) videoRef.current.currentTime = tt;
  }, []);
  // Opened from a finding link (?t=seconds): jump the player there once the media is ready.
  useEffect(() => {
    if (startAt == null) return;
    setTime(startAt);
    const v = videoRef.current;
    if (!v) return;
    if (v.readyState >= 1) {
      v.currentTime = startAt;
      return;
    }
    const go = () => (v.currentTime = startAt);
    v.addEventListener("loadedmetadata", go, { once: true });
    return () => v.removeEventListener("loadedmetadata", go);
  }, [startAt]);

  const mediaRef = useRef<HTMLDivElement>(null);
  const selectIssue = useCallback(
    (id: string, fromMedia: boolean) => {
      setSelectedId(id);
      const issue = issues.find((i) => i.id === id);
      if (issue?.time != null) seek(issue.time);
      if (fromMedia)
        setTimeout(
          () =>
            document
              .querySelector(`[data-testid="finding-group"][aria-current="true"]`)
              ?.scrollIntoView({ behavior: "smooth", block: "center" }),
          60,
        );
      else if (window.matchMedia("(max-width: 1023px)").matches)
        mediaRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    },
    [issues, seek],
  );

  const del = useMutation({
    mutationFn: () => deleteMedia(sub.id),
    onSuccess: () => {
      toast.success(t("report.deleteMediaDone"));
      setConfirmDelete(false);
      void qc.invalidateQueries({ queryKey: qk.report(sub.id) });
      void qc.invalidateQueries({ queryKey: ["promotion"] });
    },
    onError: () => toast.error(t("errors.generic")),
  });

  const summary =
    status === "ready"
      ? t("report.summaryReady", { rules: tn("count.rules", outcome.passed || rules.size) })
      : status === "review"
        ? t("report.summaryReview", { warnings: tn("count.warnings", gWarnings) })
        : gWarnings > 0
          ? t("report.summaryNeedsFixes", {
              violations: tn("count.violations", gViolations),
              warnings: tn("count.warnings", gWarnings),
            })
          : t("report.summaryNeedsFixesOnly", { violations: tn("count.violations", gViolations) });

  // VIDEO bug (2026-11-29): what the report says about speech comes from the run's transcription state, never from
  // an empty transcript alone; test-mode runs (no AI provider called) are labelled as such.
  const transcription = transcriptionView(sub.kind, run, transcript);
  const testMode = isTestModeRun(run);
  const audioMode =
    sub.kind === "video" && transcription?.assessed
      ? (run?.audio_mode as "speech" | "music_no_speech" | "no_audio" | null)
      : null;

  const meta = (
    <>
      <span className="min-w-0 truncate font-medium text-fg">
        {sub.title || t("dashboard.untitled")}
      </span>
      <span>{t(`kinds.${sub.kind}`)}</span>
      <span>{t(`platforms.${sub.platform}`)}</span>
      <span>{formatDate(sub.analyzed_at ?? sub.created_at)}</span>
      {audioMode && <span>{t(`audioMode.${audioMode}`)}</span>}
      {sub.parent_id && <Badge variant="outline">{t("report.recheckOf")}</Badge>}
    </>
  );

  const hasIssues = groups.length > 0;
  const primary = hasIssues ? (
    sub.promotion_id && isOwner ? (
      <Button asChild>
        <Link to="/promotions/$id/fix" params={{ id: sub.promotion_id }}>
          <Wand2 aria-hidden="true" />
          {t("flow.next.fix")}
        </Link>
      </Button>
    ) : (
      <Button asChild>
        <Link to="/new" search={{ parent: sub.id }}>
          <Upload aria-hidden="true" />
          {t("report.uploadFixed")}
        </Link>
      </Button>
    )
  ) : (
    <Button asChild>
      <Link to="/checks/$id/log" params={{ id: sub.id }}>
        <FileCheck2 aria-hidden="true" />
        {t("report.complianceLog")}
      </Link>
    </Button>
  );
  const secondary = hasIssues ? (
    <Button asChild variant="secondary">
      <Link to="/new" search={{ parent: sub.id }}>
        <Upload aria-hidden="true" />
        {t("report.uploadFixed")}
      </Link>
    </Button>
  ) : (
    <Button asChild variant="secondary">
      <Link to="/new">
        <Plus aria-hidden="true" />
        {t("report.newCheck")}
      </Link>
    </Button>
  );
  const menuItem =
    "flex h-11 cursor-pointer items-center gap-2.5 rounded-sm px-3 text-sm outline-none data-[highlighted]:bg-sunken";
  // Every check opens inside its advertisement, whose page has the other actions; sharing the report and deleting the
  // file are only here. A company's file is not deleted by hand: a reviewed version keeps it for the audit record.
  const more = isOwner && (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <IconButton label={t("report.moreActions")} variant="secondary">
          <MoreHorizontal />
        </IconButton>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={6}
          className="z-50 min-w-60 rounded-md border border-border bg-surface p-1.5 shadow-overlay"
        >
          <DropdownMenu.Item onSelect={() => setShareOpen(true)} className={menuItem}>
            <Share2 aria-hidden="true" className="size-4" />
            {t("report.share")}
          </DropdownMenu.Item>
          {!workspace && (
            <DropdownMenu.Item onSelect={() => rerun.mutate()} className={menuItem}>
              <RefreshCw aria-hidden="true" className="size-4" />
              {t("report.rerun")}
            </DropdownMenu.Item>
          )}
          {!workspace?.promotion.org_id && !sub.media_deleted_at && sub.file_path && (
            <DropdownMenu.Item
              onSelect={() => setConfirmDelete(true)}
              className="flex h-11 cursor-pointer items-center gap-2.5 rounded-sm px-3 text-sm text-red outline-none data-[highlighted]:bg-red-bg"
            >
              <Trash2 aria-hidden="true" className="size-4" />
              {t("report.deleteMedia")}
            </DropdownMenu.Item>
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
  const quotes = findings
    .filter((f) => f.evidence_text)
    .map((f) => ({ id: f.id, quote: f.evidence_text!, severity: f.severity }));

  return (
    <Page
      wide={Boolean(workspace)}
      className={cn("flex flex-col gap-5 sm:gap-6", workspace && "pt-4 sm:pt-6")}
    >
      <Verdict
        tone={tone}
        status={status}
        summary={summary}
        counts={{
          violations: gViolations,
          warnings: gWarnings,
          passed: bundle.ruleChecks.length ? outcome.passed : null,
        }}
        meta={meta}
        actions={
          workspace ? (
            more
          ) : (
            <>
              {primary}
              {secondary}
              {more}
            </>
          )
        }
      />

      {!workspace && (
        <MobileActionBar>
          <div className="flex gap-2 [&>*]:flex-1">
            {primary}
            {secondary}
          </div>
        </MobileActionBar>
      )}

      <HonestyNotice bundle={bundle} />

      {isOwner &&
        currentVersion &&
        bundle.rulebookVersion &&
        currentVersion !== bundle.rulebookVersion && (
          <p className="flex flex-wrap items-center gap-3 rounded-md border border-border bg-surface px-4 py-3 text-sm">
            <RefreshCw aria-hidden="true" className="size-4 text-fg-muted" />
            <span className="min-w-0 flex-1">
              {t("report.rerunHint", { old: bundle.rulebookVersion, current: currentVersion })}
            </span>
            <Button
              size="sm"
              variant="secondary"
              loading={rerun.isPending}
              onClick={() => rerun.mutate()}
            >
              {t("report.rerun")}
            </Button>
          </p>
        )}

      {status === "ready" && (!workspace || bundle.parent) && <ReadyComparison bundle={bundle} />}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-start lg:gap-6">
        <div className="flex min-w-0 flex-col gap-5">
          {testMode && (
            <p
              role="note"
              data-testid="test-mode-banner"
              className="flex items-start gap-2 rounded-md border border-amber/40 bg-amber-bg px-4 py-3 text-sm text-amber-text"
            >
              <FlaskConical aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              {t("flow.transcript.testModeBanner")}
            </p>
          )}
          <TranscriptStatusNote view={transcription} />
          <IssueList
            findings={findings}
            issues={issues}
            ws={workspace ?? null}
            selectedId={selectedId}
            onSelect={(id) => selectIssue(id, false)}
            submissionId={sub.id}
            ruleVersion={ruleVersion}
            checklist={checklist}
            rulesById={bundle.rulesById}
          />
          {sub.kind === "video" && selectedId && (
            <p className="sr-only" aria-live="polite">
              {formatClock(issues.find((i) => i.id === selectedId)?.time)}
            </p>
          )}
          {changer && (
            <NextSteps
              bundle={bundle}
              hasIssues={hasIssues}
              org={org}
              standaloneOwner={!workspace && isOwner}
            />
          )}
        </div>

        <div
          ref={mediaRef}
          className="order-first flex scroll-mt-20 flex-col gap-4 lg:sticky lg:top-24 lg:order-last"
        >
          <MediaPanel
            ref={videoRef}
            submission={sub}
            mediaUrl={bundle.mediaUrl}
            mediaPending={bundle.mediaPending}
            duration={duration}
            time={time}
            issues={issues}
            selectedId={selectedId}
            onTime={setTime}
            onSeek={seek}
            onSelectIssue={(id) => selectIssue(id, true)}
            quotes={quotes}
          />
          {sub.kind === "video" && (
            <TranscriptPanel
              segments={transcript}
              time={time}
              onSeek={seek}
              view={transcription}
              seekDisabled={
                !sub.is_demo && Boolean(sub.file_path) && !bundle.mediaUrl && !bundle.mediaPending
              }
            />
          )}
        </div>
      </div>

      <RuleOutcomes bundle={bundle} />

      <Disclaimer className="pt-1" />

      {isOwner && (
        <ShareDialog submissionId={sub.id} open={shareOpen} onOpenChange={setShareOpen} />
      )}

      <Dialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={t("report.deleteMediaTitle")}
        description={t("report.deleteMediaBody")}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmDelete(false)}>
              {t("common.cancel")}
            </Button>
            <Button variant="danger" loading={del.isPending} onClick={() => del.mutate()}>
              {t("common.delete")}
            </Button>
          </>
        }
      />
    </Page>
  );
}
