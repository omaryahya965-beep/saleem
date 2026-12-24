import { ChevronDown, FileText, Film, ImageOff, TriangleAlert, VolumeX } from "lucide-react";
import { forwardRef, useEffect, useRef, type ReactNode } from "react";
import { Card, VideoTimeline, type IssueView } from "@/components/ui";
import { formatClock, useI18n } from "@/i18n";
import type { Submission, TranscriptSegment } from "@/lib/api/data";
import { cn } from "@/lib/utils";
import { highlightSpans } from "./model";
import type { TranscriptionView } from "./transcription";

type Quote = { id: string; quote: string; severity: "violation" | "warning" };

interface MediaPanelProps {
  submission: Submission;
  mediaUrl: string | null;
  /** The address of an uploaded file is still being asked for. */
  mediaPending?: boolean;
  duration: number;
  time: number;
  issues: IssueView[];
  selectedId: string | null;
  onTime: (t: number) => void;
  onSeek: (t: number) => void;
  onSelectIssue: (id: string) => void;
  /** Quoted evidence to highlight in the checked text and caption (where each issue appeared). */
  quotes?: Quote[];
}

/** Text with the quoted evidence marked; a mark selects its issue. */
function Highlighted({
  text,
  quotes,
  selectedId,
  onSelect,
}: {
  text: string;
  quotes: Quote[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const { t } = useI18n();
  return (
    <>
      {highlightSpans(text, quotes).map((s, i) =>
        s.id ? (
          <mark
            key={i}
            role="button"
            tabIndex={0}
            data-testid="evidence-mark"
            title={t("flow.issues.showIssue")}
            onClick={() => onSelect(s.id!)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSelect(s.id!);
              }
            }}
            className={cn(
              "cursor-pointer rounded-[3px] px-0.5 text-fg underline decoration-2 underline-offset-4",
              s.severity === "violation"
                ? "bg-red-bg decoration-red/70"
                : "bg-amber-bg decoration-amber",
              selectedId === s.id && "outline-2 outline-ink",
            )}
          >
            {s.text}
          </mark>
        ) : (
          <span key={i}>{s.text}</span>
        ),
      )}
    </>
  );
}

/** Player (video / image / text) + issue timeline. The <video> element is controlled via ref by the parent. */
export const MediaPanel = forwardRef<HTMLVideoElement, MediaPanelProps>(function MediaPanel(
  {
    submission,
    mediaUrl,
    mediaPending = false,
    duration,
    time,
    issues,
    selectedId,
    onTime,
    onSeek,
    onSelectIssue,
    quotes = [],
  },
  videoRef,
) {
  const { t } = useI18n();
  const timed = issues.filter((i) => i.time !== null);
  // Uploaded media is purged 24 h after the check; a missing signed URL for a real upload means the same.
  const deleted =
    Boolean(submission.media_deleted_at) ||
    (!submission.is_demo && Boolean(submission.file_path) && !mediaUrl && !mediaPending);

  let media: ReactNode;
  if (submission.kind === "text") {
    media = (
      <div className="flex min-h-40 flex-col gap-3 rounded-md bg-sunken p-5">
        <span className="flex items-center gap-2 text-xs font-medium text-fg-muted">
          <FileText aria-hidden="true" className="size-4" />
          {t("report.textHeading")}
        </span>
        <p dir="auto" className="leading-loose whitespace-pre-wrap text-fg">
          <Highlighted
            text={submission.text_content || submission.caption || ""}
            quotes={quotes}
            selectedId={selectedId}
            onSelect={onSelectIssue}
          />
        </p>
      </div>
    );
  } else if (mediaUrl && submission.kind === "image") {
    media = (
      <img
        src={mediaUrl}
        alt={t("report.imageAlt")}
        className="max-h-[48dvh] w-full rounded-md bg-ink object-contain lg:max-h-[62dvh]"
      />
    );
  } else if (mediaUrl && submission.kind === "video") {
    media = (
      <video
        ref={videoRef}
        src={mediaUrl}
        controls
        playsInline
        preload="metadata"
        aria-label={t("report.playerLabel")}
        onTimeUpdate={(e) => onTime(e.currentTarget.currentTime)}
        className="aspect-[9/16] max-h-[48dvh] w-full rounded-md bg-ink object-contain lg:max-h-[56dvh]"
      />
    );
  } else if (mediaUrl && submission.kind === "pdf") {
    media = (
      <a
        href={mediaUrl}
        target="_blank"
        rel="noreferrer"
        className="flex min-h-40 flex-col items-center justify-center gap-2 rounded-md bg-sunken p-5 text-center text-sm font-medium text-green underline-offset-4 hover:underline"
      >
        <FileText aria-hidden="true" className="size-8" />
        {t("flow.report.openPdf")}
      </a>
    );
  } else {
    media = (
      <div
        data-testid={deleted ? "media-deleted" : undefined}
        className="flex aspect-[4/3] max-h-[40dvh] w-full flex-col items-center justify-center gap-3 rounded-md bg-ink px-6 text-center text-paper/85"
      >
        {deleted ? (
          <ImageOff aria-hidden="true" className="size-8 text-mint" />
        ) : (
          <Film aria-hidden="true" className="size-8 text-mint" />
        )}
        {submission.kind === "video" && (
          <span className="tabular font-display text-3xl text-paper">{formatClock(time)}</span>
        )}
        <p className="prose-measure text-sm">
          {deleted ? t("report.mediaDeletedNote") : t("report.noMediaDemo")}
        </p>
      </div>
    );
  }

  return (
    <Card className="flex flex-col gap-4 p-3 sm:p-4" data-testid="media-panel">
      {media}
      {submission.kind === "video" && duration > 0 && (
        <VideoTimeline
          duration={duration}
          currentTime={time}
          markers={timed.map((i) => ({
            id: i.id,
            t: i.time ?? 0,
            severity: i.severity,
            title: i.title,
          }))}
          selectedId={selectedId}
          onSeek={onSeek}
          onSelectMarker={onSelectIssue}
          seekDisabled={deleted}
          className="px-1"
        />
      )}
      {submission.kind !== "text" && submission.caption && (
        <div className="flex flex-col gap-1 border-t border-border px-1 pt-3">
          <span className="text-xs font-medium text-fg-muted">{t("flow.where.caption")}</span>
          <p dir="auto" className="text-sm leading-relaxed whitespace-pre-wrap text-fg">
            <Highlighted
              text={submission.caption}
              quotes={quotes}
              selectedId={selectedId}
              onSelect={onSelectIssue}
            />
          </p>
        </div>
      )}
    </Card>
  );
});

/** Why the report shows what it shows about speech (VIDEO bug): one note per transcription state. */
export function TranscriptStatusNote({ view }: { view: TranscriptionView | null }) {
  const { t } = useI18n();
  if (
    !view ||
    view.state === "completed" ||
    view.state === "unknown" ||
    view.state === "transcribing"
  )
    return null;
  const body =
    view.state === "no_speech" ||
    view.state === "no_audio_track" ||
    view.state === "not_performed_test_mode"
      ? t(`flow.transcript.body.${view.state}`)
      : view.state === "requires_review" && !view.assessed
        ? t("flow.transcript.body.unconfirmed")
        : view.state === "requires_review" || view.state === "partial"
          ? t("flow.transcript.body.unclear")
          : t("flow.transcript.body.notAssessed");
  const quiet = view.assessed;
  const Icon =
    view.state === "no_speech" || view.state === "no_audio_track" ? VolumeX : TriangleAlert;
  return (
    <div
      role="note"
      data-testid="transcript-status"
      data-state={view.state}
      className={cn(
        "flex items-start gap-2 rounded-md px-4 py-3 text-sm",
        quiet ? "bg-sunken text-fg" : "border border-amber/40 bg-amber-bg text-amber-text",
      )}
    >
      <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <p>
        <span className="font-bold">{t(`flow.transcript.state.${view.state}`)}. </span>
        {body}
        {view.reason === "legacy" && (
          <span className="block text-xs text-fg-muted">{t("flow.transcript.legacy")}</span>
        )}
      </p>
    </div>
  );
}

/**
 * The full transcript, one line per timed segment (Arabic, right to left); the active segment is highlighted and
 * selecting a line seeks the player. Unclear segments are marked. Collapsible; open when there is a transcript.
 * When there is none, the transcription state says why (never «no speech» unless the analysis established it).
 */
export function TranscriptPanel({
  segments,
  time,
  onSeek,
  view = null,
  noSpeech = false,
  seekDisabled = false,
}: {
  segments: (TranscriptSegment & { uncertain?: boolean })[];
  time: number;
  onSeek: (t: number) => void;
  /** Transcription state of the run (features/reports/transcription.ts). */
  view?: TranscriptionView | null;
  /** Older callers: the clip has no speech (only honoured when no state is given). */
  noSpeech?: boolean;
  /** Media deleted: the transcript stays readable but lines no longer seek. */
  seekDisabled?: boolean;
}) {
  const { t } = useI18n();
  const listRef = useRef<HTMLOListElement>(null);
  const active = segments.findIndex((s) => time >= s.start && time < s.end);
  const uncertain = segments.some((s) => s.uncertain);

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>("[data-active=true]");
    if (el && listRef.current) {
      const box = listRef.current;
      box.scrollTo?.({
        top: el.offsetTop - box.clientHeight / 2 + el.clientHeight / 2,
        behavior: "smooth",
      });
    }
  }, [active]);

  const emptyText = view
    ? view.state === "unknown"
      ? t("flow.transcript.empty")
      : t(`flow.transcript.state.${view.state}`)
    : noSpeech
      ? t("flow.transcript.state.no_speech")
      : t("flow.transcript.empty");

  return (
    <details
      className="group rounded-lg border border-border bg-surface"
      open={segments.length > 0}
      data-testid="transcript-panel"
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-5 py-3.5 text-sm font-bold [&::-webkit-details-marker]:hidden">
        <span>
          {t("flow.transcript.heading")}
          {segments.length > 0 && (
            <span className="ms-2 text-xs font-normal text-fg-muted">
              {t("flow.transcript.segments", { n: segments.length })}
            </span>
          )}
        </span>
        <ChevronDown
          aria-hidden="true"
          className="size-4 text-fg-muted transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="border-t border-border">
        {segments.length === 0 ? (
          <p className="px-5 py-4 text-sm text-fg-muted" data-testid="transcript-empty">
            {emptyText}
          </p>
        ) : (
          <>
            {!seekDisabled && (
              <p className="px-5 pt-3 text-xs text-fg-muted">{t("flow.transcript.seekHint")}</p>
            )}
            <ol ref={listRef} dir="rtl" lang="ar" className="relative max-h-96 overflow-y-auto p-2">
              {segments.map((s, i) => (
                <li
                  key={i}
                  data-active={i === active}
                  data-uncertain={s.uncertain ? "true" : undefined}
                >
                  <button
                    type="button"
                    disabled={seekDisabled}
                    onClick={() => onSeek(s.start)}
                    className={cn(
                      "disabled:cursor-default",
                      "flex w-full gap-3 rounded-sm px-3 py-2 text-start transition-colors duration-150",
                      i === active ? "bg-green-bg" : "hover:bg-sunken",
                    )}
                  >
                    <span
                      dir="ltr"
                      className="tabular shrink-0 pt-0.5 text-xs font-bold text-green"
                    >
                      {formatClock(s.start)}
                    </span>
                    <span
                      dir="auto"
                      className={cn(
                        "text-sm leading-relaxed text-fg",
                        s.uncertain &&
                          "underline decoration-amber decoration-dotted underline-offset-4",
                      )}
                    >
                      {s.text}
                      {s.uncertain && (
                        <span className="ms-2 inline-block rounded-full bg-amber-bg px-1.5 py-0.5 text-[11px] font-medium text-amber-text">
                          {t("flow.transcript.uncertain")}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
            {uncertain && (
              <p className="px-5 pb-3 text-xs text-fg-muted">
                {t("flow.transcript.uncertainHint")}
              </p>
            )}
          </>
        )}
      </div>
    </details>
  );
}
