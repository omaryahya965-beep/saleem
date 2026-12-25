// Processing view (FLOW redesign, D249): one calm card with an honest progress ring, the real pipeline stages for this
// kind of content, elapsed time, and the only action that makes sense now (cancel). Failures are shown as failures,
// with the stored reason, the stage where it stopped, automatic retry for transient provider errors, and a manual retry.
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, CircleX, Play, RotateCcw, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, Dialog, Page, Spinner, toast } from "@/components/ui";
import { formatClock, useI18n, type TKey } from "@/i18n";
import { useAuth } from "@/lib/api/auth";
import {
  cancelSubmission,
  fetchRecentDurations,
  resumesAfterUpload,
  retrySubmission,
  startAnalysis,
  startFailed,
  UPLOAD_INCOMPLETE,
  type Submission,
} from "@/lib/api/data";
import { cn } from "@/lib/utils";
import {
  analysisNeverStarted,
  analysisStartStalled,
  fileGone,
  pipelineErrorText,
  usualDuration,
} from "./model";
import { qk, warmReportReferences } from "@/lib/api/hooks";
import {
  originalRecoverable,
  retryOriginal,
  useOriginalsRecovered,
  useOriginalState,
} from "@/lib/api/originals";

/** The order the pipeline really works in (analyze/index.ts): the rule engine runs on what the analysis read. */
const STEPS = ["upload", "transcribe", "llm", "deterministic", "merge"] as const;
type StepKey = (typeof STEPS)[number];

/** Stage labels that match the content: «transcribing speech» only for video. */
function stepLabel(key: StepKey, kind: string): TKey {
  if (key === "transcribe")
    return kind === "video"
      ? "processing.stepTranscribe"
      : kind === "pdf"
        ? "flow.processing.readPdf"
        : kind === "image"
          ? "flow.processing.readImage"
          : "flow.processing.readText";
  return {
    upload: "processing.stepUpload",
    deterministic: "processing.stepDeterministic",
    llm: kind === "text" ? "flow.processing.llmText" : "processing.stepLlm",
    merge: "processing.stepMerge",
  }[key] as TKey;
}

export const CANCELLED = "cancelled_by_user";

/** Provider failures that pass on their own (Google overload, outage, per-minute limit): retried automatically. */
const TRANSIENT_ERRORS = new Set([
  "code:provider_overloaded",
  "code:provider_provider_down",
  "code:provider_rate_limited",
]);
/** Wait before each automatic retry; after the last one the user retries by hand. */
const AUTO_RETRY_DELAYS_S = [30, 60, 120, 180, 300];
/** Automatic retries already made per submission in this browser session (survives remounts). */
const autoRetries = new Map<string, number>();

function stepIndex(sub: Submission): number {
  // A check that waits for its original file has finished everything else.
  if (sub.status === "queued" && sub.error_message !== UPLOAD_INCOMPLETE) return 1;
  const i = STEPS.findIndex((s) => s === sub.current_step);
  return i < 0 ? (sub.current_step === "done" ? STEPS.length : 1) : i;
}

function useNow(intervalMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

/** The filled arc is what is finished; the turning segment only says that the current stage is still working. */
function Ring({ value, failed, idle }: { value: number; failed: boolean; idle: boolean }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative grid size-36 place-items-center">
      <svg viewBox="0 0 120 120" className="absolute inset-0 -rotate-90" aria-hidden="true">
        <circle cx="60" cy="60" r={r} fill="none" strokeWidth="8" className="stroke-sunken" />
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.min(100, Math.max(0, value)) / 100)}
          className={cn(
            "transition-[stroke-dashoffset] duration-700 ease-out",
            failed ? "stroke-red" : "stroke-green",
          )}
        />
      </svg>
      {!failed && !idle && (
        <svg
          viewBox="0 0 120 120"
          className="absolute inset-0 animate-spin [animation-duration:2.4s] motion-reduce:hidden"
          aria-hidden="true"
        >
          <circle
            cx="60"
            cy="60"
            r={r}
            fill="none"
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={`${c * 0.06} ${c}`}
            className="stroke-green/40"
          />
        </svg>
      )}
      {failed ? (
        <CircleX aria-hidden="true" className="size-10 text-red" />
      ) : (
        <span className="tabular text-3xl font-bold text-fg">
          {Math.round(value)}
          <span className="text-lg text-fg-muted">٪</span>
        </span>
      )}
    </div>
  );
}

/**
 * How long this reader's last finished checks of the same kind took, from start to report (median, seconds). Shown only
 * when there are at least three: an estimate comes from real checks or is not shown.
 */
function useUsualDuration(sub: Submission, enabled: boolean): number | null {
  const q = useQuery({
    queryKey: ["usual-duration", sub.kind, sub.user_id],
    queryFn: () => fetchRecentDurations(sub.kind),
    enabled,
    staleTime: 10 * 60_000,
  });
  return usualDuration(q.data ?? [], sub.duration_seconds);
}

export function ProcessingView({ submission: sub }: { submission: Submission }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const qc = useQueryClient();
  const [confirmCancel, setConfirmCancel] = useState(false);
  const now = useNow(1000);
  const failed = sub.status === "failed";
  const cancelled = failed && sub.error_message === CANCELLED;
  const current = stepIndex(sub);
  const progress = failed ? sub.progress : Math.max(sub.progress, 3);
  const isOwner = Boolean(user && sub.user_id === user.id);
  const gone = fileGone(sub);
  // The original file can still be on its way while the check already runs (only this tab knows).
  const original = useOriginalState(sub.id);
  const waitsForFile = sub.status === "queued" && sub.error_message === UPLOAD_INCOMPLETE;
  // Not sent from this tab, or not here at all: nothing moves until the file arrives, and the page must not say it does.
  // Right after opening SALEEM the page first looks whether this browser kept the file (recoverOriginals).
  const looked = useOriginalsRecovered();
  const fileMissing =
    !failed && (original === "failed" || (waitsForFile && !original && (looked || !isOwner)));
  const usual = useUsualDuration(sub, !failed);
  // The rulebook and sources the report shows are fetched now, so the report opens as soon as it is ready.
  useEffect(() => {
    if (!failed) warmReportReferences(qc);
  }, [failed, qc]);

  const elapsed = Math.max(0, (now - new Date(sub.created_at).getTime()) / 1000);
  const slow = elapsed > 240;

  const refresh = () => qc.invalidateQueries({ queryKey: qk.submission(sub.id) });

  const cancel = useMutation({
    mutationFn: () => cancelSubmission(sub.id),
    onSuccess: () => {
      setConfirmCancel(false);
      toast.message(t("processing.cancelled"));
      void refresh();
    },
    onError: () => toast.error(t("errors.generic")),
  });

  const retry = useMutation({
    mutationFn: async () => {
      // The original that failed to upload is still in this tab: it is sent again first, which also resumes a check that
      // was only waiting for it.
      if (original === "failed") await retryOriginal(sub.id);
      const waited = original === "failed" && resumesAfterUpload(sub);
      if (failed && !waited) await retrySubmission(sub.id);
    },
    onSuccess: () => {
      toast.message(t("processing.retrying"));
      void refresh();
    },
    onError: () => toast.error(t("errors.generic")),
  });

  // The file has just been stored, or could not be: the check may have gone on.
  useEffect(() => {
    if (original === "stored") void qc.invalidateQueries({ queryKey: qk.submission(sub.id) });
  }, [original, qc, sub.id]);

  // The file is stored, yet the check still waits: ask it to go on (harmless when it already does).
  const stuck = isOwner && waitsForFile && original === "stored";
  const { mutate: goOn } = useMutation({ mutationFn: () => startAnalysis(sub.id) });
  useEffect(() => {
    if (!stuck) return;
    const timer = setInterval(() => goOn(), 10_000);
    return () => clearInterval(timer);
  }, [stuck, goOn]);

  // A temporary provider failure retries itself (the run resumes: upload, frames and transcript are kept).
  const autoCount = autoRetries.get(sub.id) ?? 0;
  const autoRetry =
    failed &&
    !gone &&
    isOwner &&
    TRANSIENT_ERRORS.has(sub.error_message ?? "") &&
    autoCount < AUTO_RETRY_DELAYS_S.length;
  const [retryAt, setRetryAt] = useState<number | null>(null);
  const retryNow = retry.mutate;
  useEffect(() => {
    if (!autoRetry) return;
    const delay = AUTO_RETRY_DELAYS_S[autoCount]! * 1000;
    setRetryAt(Date.now() + delay);
    const id = setTimeout(() => {
      autoRetries.set(sub.id, autoCount + 1);
      retryNow();
    }, delay);
    return () => {
      clearTimeout(id);
      setRetryAt(null);
    };
  }, [autoRetry, autoCount, sub.id, retryNow]);
  const retryIn = autoRetry && retryAt ? Math.max(0, Math.ceil((retryAt - now) / 1000)) : null;

  const stalled = !failed && analysisStartStalled(sub, now, startFailed(sub.id));
  const restart = useMutation({
    mutationFn: () => startAnalysis(sub.id),
    onSuccess: () => void refresh(),
    onError: () => toast.error(t("processing.startFailedTitle")),
  });

  const failedStage = t(stepLabel(STEPS[Math.min(current, STEPS.length - 1)]!, sub.kind));

  // QA3-4: a saved check that was never started is not "running" and not a connection problem.
  if (!failed && analysisNeverStarted(sub, now, startFailed(sub.id)))
    return (
      <Page narrow className="flex flex-col gap-6">
        <section
          className="flex flex-col items-center gap-4 rounded-lg border border-border bg-surface px-5 py-10 text-center sm:px-10"
          data-testid="not-started"
        >
          <h1 className="text-2xl font-bold sm:text-3xl">{t("flow.processing.notStartedTitle")}</h1>
          <p className="prose-measure text-fg-muted">
            {t(gone ? "flow.processing.fileDeletedBody" : "flow.processing.notStartedBody")}
          </p>
          {sub.title && (
            <p className="inline-flex rounded-full bg-sunken px-3 py-1 text-sm font-medium text-fg">
              <bdi>{sub.title}</bdi>
            </p>
          )}
          {isOwner && gone && (
            <Button asChild>
              <Link to="/new" search={sub.promotion_id ? { promotion: sub.promotion_id } : {}}>
                {t("flow.processing.uploadAgain")}
              </Link>
            </Button>
          )}
          {isOwner && !gone && (
            <Button
              icon={<Play />}
              loading={restart.isPending}
              onClick={() => restart.mutate()}
              data-testid="not-started-start"
            >
              {t("flow.processing.startNow")}
            </Button>
          )}
        </section>
      </Page>
    );

  return (
    <Page narrow className="flex flex-col gap-6">
      <section
        className="flex flex-col overflow-hidden rounded-lg border border-border bg-surface"
        data-testid="processing-view"
        data-state={failed ? (cancelled ? "cancelled" : "failed") : "running"}
      >
        <div className="flex flex-col items-center gap-4 px-5 pt-8 pb-6 text-center sm:px-10 sm:pt-10">
          <Ring value={progress} failed={failed} idle={waitsForFile && fileMissing} />
          <div className="flex flex-col gap-1.5">
            <h1 className="text-2xl font-bold sm:text-3xl" aria-live="polite">
              {cancelled
                ? t("processing.cancelledTitle")
                : failed
                  ? t("processing.failedTitle")
                  : t(waitsForFile ? "flow.processing.waitingTitle" : "flow.processing.title")}
            </h1>
            {!fileMissing && (
              <p className="prose-measure text-fg-muted">
                {failed
                  ? cancelled
                    ? t("flow.processing.cancelledBody")
                    : t("processing.failedBody", { stage: failedStage })
                  : t(
                      original === "uploading"
                        ? originalRecoverable(sub.id)
                          ? "flow.processing.keepOpenKept"
                          : "flow.processing.keepOpen"
                        : "flow.processing.subtitle",
                    )}
              </p>
            )}
            {sub.title && (
              <p className="mt-1 inline-flex self-center rounded-full bg-sunken px-3 py-1 text-sm font-medium text-fg">
                <bdi>{sub.title}</bdi>
              </p>
            )}
          </div>
          {!failed && (
            <span
              className="sr-only"
              role="progressbar"
              aria-valuenow={progress}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={t("processing.progressLabel")}
            />
          )}
        </div>

        {failed && !cancelled && sub.error_message && (
          <div className="mx-5 rounded-md border border-red/20 bg-red-bg/60 p-4 text-sm sm:mx-10">
            <p className="font-bold text-red">{t("processing.reason")}</p>
            <p dir="auto" className="mt-1 break-words text-fg">
              {pipelineErrorText(sub.error_message, t)}
            </p>
            <p className="mt-2 text-xs text-fg-muted">{t("flow.processing.notCharged")}</p>
            {retryIn !== null && (
              <p
                data-testid="auto-retry"
                aria-live="polite"
                className="tabular mt-2 font-medium text-fg"
              >
                {t("processing.autoRetry", {
                  s: retryIn,
                  n: autoCount + 1,
                  max: AUTO_RETRY_DELAYS_S.length,
                })}
              </p>
            )}
          </div>
        )}

        {fileMissing && (
          <div
            role="alert"
            data-testid="file-missing"
            className="mx-5 flex flex-col gap-3 rounded-md border border-red/20 bg-red-bg/60 p-4 text-sm sm:mx-10 sm:flex-row sm:items-center sm:justify-between"
          >
            <p className="text-fg">
              {t(original ? "flow.processing.fileNotSent" : "flow.processing.fileElsewhere")}
            </p>
            {isOwner && original && (
              <Button icon={<RotateCcw />} loading={retry.isPending} onClick={() => retry.mutate()}>
                {t("flow.processing.sendAgain")}
              </Button>
            )}
            {isOwner && !original && (
              <Button asChild variant="secondary">
                <Link to="/new" search={sub.promotion_id ? { promotion: sub.promotion_id } : {}}>
                  {t("flow.processing.uploadAgain")}
                </Link>
              </Button>
            )}
          </div>
        )}

        {stalled && (
          <div
            role="alert"
            data-testid="start-failed"
            className="mx-5 flex flex-col gap-3 rounded-md border border-red/20 bg-red-bg/60 p-4 text-sm sm:mx-10 sm:flex-row sm:items-center sm:justify-between"
          >
            <div>
              <p className="font-bold text-red">{t("processing.startFailedTitle")}</p>
              <p className="mt-1 text-fg">{t("processing.startFailedBody")}</p>
            </div>
            {isOwner && (
              <Button
                icon={<RotateCcw />}
                loading={restart.isPending}
                onClick={() => restart.mutate()}
              >
                {t("processing.retry")}
              </Button>
            )}
          </div>
        )}

        <ol
          className="mx-5 my-6 flex flex-col gap-1 sm:mx-10"
          aria-label={t("processing.progressLabel")}
        >
          {STEPS.map((key, i) => {
            const reached =
              i < current ? "done" : i === current && !failed ? "current" : "upcoming";
            let state: "done" | "current" | "failed" | "upcoming" = reached;
            if (failed && i === current) state = cancelled ? "upcoming" : "failed";
            else if (key === "upload" && fileMissing) state = "failed";
            else if (key === "upload" && !failed && original === "uploading") state = "current";
            // The report is written once the file is here, not now.
            else if (key === "merge" && waitsForFile) state = "upcoming";
            return (
              <li
                key={key}
                data-state={state}
                aria-current={state === "current" ? "step" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-md px-3 py-2.5 text-sm",
                  state === "current" && "bg-green-bg/60",
                  state === "failed" && "bg-red-bg/60",
                )}
              >
                <span
                  className={cn(
                    "grid size-7 shrink-0 place-items-center rounded-full",
                    state === "done" && "bg-green text-white",
                    state === "current" && "bg-surface text-green",
                    state === "failed" && "bg-red text-white",
                    state === "upcoming" && "border border-border text-fg-muted",
                  )}
                >
                  {state === "done" ? (
                    <Check aria-hidden="true" className="size-4" />
                  ) : state === "current" ? (
                    <Spinner className="size-4" />
                  ) : state === "failed" ? (
                    <X aria-hidden="true" className="size-4" />
                  ) : (
                    <span className="tabular text-xs">{i + 1}</span>
                  )}
                </span>
                <span
                  className={cn(
                    "flex-1",
                    state === "upcoming" ? "text-fg-muted" : "font-medium text-fg",
                    state === "failed" && "text-red",
                  )}
                >
                  {t(stepLabel(key, sub.kind))}
                  {state === "current" && key === "transcribe" && sub.kind === "video" && (
                    <span className="block text-xs font-normal text-fg-muted">
                      {t("flow.processing.alongside")}
                    </span>
                  )}
                </span>
                {state === "current" && (
                  <span className="text-xs text-green">{t("flow.processing.now")}</span>
                )}
              </li>
            );
          })}
        </ol>

        <div className="flex flex-col gap-3 border-t border-border bg-sunken/40 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-10">
          {failed ? (
            <>
              <p className="text-xs text-fg-muted">
                {t(gone ? "flow.processing.fileDeletedHint" : "flow.processing.failedHint")}
              </p>
              <div className="flex flex-col-reverse gap-2 sm:flex-row">
                <Button asChild variant="secondary">
                  <Link
                    to="/new"
                    search={gone && sub.promotion_id ? { promotion: sub.promotion_id } : {}}
                  >
                    {t(gone ? "flow.processing.uploadAgain" : "processing.startOver")}
                  </Link>
                </Button>
                {isOwner && !gone && (
                  <Button
                    icon={<RotateCcw />}
                    loading={retry.isPending}
                    disabled={original === "uploading"}
                    onClick={() => retry.mutate()}
                  >
                    {t("processing.retry")}
                  </Button>
                )}
              </div>
            </>
          ) : (
            <>
              <p className="tabular text-xs text-fg-muted">
                {t("flow.processing.elapsed", { time: formatClock(elapsed) })}
                {usual !== null && !slow && (
                  <span className="ms-2" data-testid="usual-duration">
                    {t("flow.processing.usual", { time: formatClock(usual) })}
                  </span>
                )}
                {slow && <span className="ms-2 text-amber-text">{t("processing.slow")}</span>}
              </p>
              {isOwner && (
                <Button variant="ghost" size="sm" onClick={() => setConfirmCancel(true)}>
                  {t("processing.cancel")}
                </Button>
              )}
            </>
          )}
        </div>
      </section>

      <Dialog
        open={confirmCancel}
        onOpenChange={setConfirmCancel}
        title={t("processing.cancelTitle")}
        description={t("processing.cancelBody")}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmCancel(false)}>
              {t("processing.keepGoing")}
            </Button>
            <Button variant="danger" loading={cancel.isPending} onClick={() => cancel.mutate()}>
              {t("processing.cancelConfirm")}
            </Button>
          </>
        }
      />
    </Page>
  );
}
