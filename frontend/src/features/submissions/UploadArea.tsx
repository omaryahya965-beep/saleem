// New Ad flow upload area (FLOW redesign, D249): a large drag-and-drop target with the format and size guidance of
// the chosen content type, inline validation (lib/media: type, ≤ 25 MB, video ≤ 90 s), and a real preview once a file
// is chosen (the image itself, the video poster with its duration, or the document card).
import {
  FileText,
  FileVideo,
  Image as ImageIcon,
  Play,
  RefreshCw,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { useEffect, useId, useRef, useState, type DragEvent } from "react";
import { Button, Spinner } from "@/components/ui";
import { formatClock, useI18n } from "@/i18n";
import {
  ACCEPT,
  MAX_VIDEO_SECONDS,
  inspectMedia,
  type InspectedMedia,
  type MediaError,
  type MediaKind,
} from "@/lib/media";
import { cn } from "@/lib/utils";

const FORMATS: Record<MediaKind, string> = {
  video: "MP4 · MOV · WebM",
  image: "JPG · PNG · WebP",
  pdf: "PDF",
};

export function UploadArea({
  kind,
  value,
  onChange,
  invalid,
  describedBy,
}: {
  kind: MediaKind;
  value: InspectedMedia | null;
  onChange: (media: InspectedMedia | null) => void;
  /** The step was validated without a file: outline the target. */
  invalid?: boolean;
  describedBy?: string;
}) {
  const { t, formatBytes } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MediaError | null>(null);
  const id = useId();

  // The page owns the preview URL (it shows it again in the summary and the side preview) and revokes it.
  useEffect(() => setError(null), [kind]);

  const handle = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    const res = await inspectMedia(file, kind);
    setBusy(false);
    if (res.ok) onChange(res.media);
    else {
      setError(res.error);
      onChange(null);
    }
  };

  const errorText = error
    ? error.code === "type"
      ? t("flow.upload.errorType", { formats: FORMATS[kind] })
      : error.code === "size"
        ? t("dropzone.errorSize", { size: formatBytes(error.bytes) })
        : error.code === "duration"
          ? t("dropzone.errorDuration", { duration: formatClock(error.seconds) })
          : t("dropzone.errorRead")
    : null;

  const input = (
    <input
      ref={inputRef}
      id={id}
      type="file"
      className="sr-only"
      data-testid="upload-input"
      accept={ACCEPT[kind].join(",")}
      aria-describedby={[`${id}-hint`, errorText ? `${id}-err` : null, describedBy]
        .filter(Boolean)
        .join(" ")}
      onChange={(e) => {
        void handle(e.target.files?.[0]);
        e.target.value = "";
      }}
    />
  );

  const Icon = kind === "video" ? FileVideo : kind === "pdf" ? FileText : ImageIcon;

  if (value) {
    return (
      <div
        className="overflow-hidden rounded-lg border border-border bg-surface"
        data-testid="upload-preview"
      >
        {input}
        {value.previewUrl ? (
          <div className="relative grid max-h-80 place-items-center overflow-hidden bg-ink">
            <img
              src={value.previewUrl}
              alt={t("flow.upload.previewAlt")}
              className="max-h-80 w-full object-contain"
            />
            {kind === "video" && (
              <span className="absolute grid size-14 place-items-center rounded-full bg-ink/70 text-white">
                <Play aria-hidden="true" className="size-6 ltr:translate-x-0.5" />
              </span>
            )}
            {value.duration != null && (
              <span className="tabular absolute bottom-3 end-3 rounded-full bg-ink/80 px-2.5 py-1 text-xs font-medium text-white">
                {formatClock(value.duration)}
              </span>
            )}
          </div>
        ) : (
          <div className="grid h-40 place-items-center bg-sunken">
            <span className="grid size-16 place-items-center rounded-2xl bg-surface text-green shadow-raised">
              <Icon aria-hidden="true" className="size-8" />
            </span>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3 p-4">
          <div className="min-w-0 flex-1 basis-48">
            <p dir="auto" className="truncate font-medium text-fg">
              {value.file.name}
            </p>
            <p className="tabular text-sm text-fg-muted">
              {formatBytes(value.bytes)}
              {value.duration != null && ` · ${formatClock(value.duration)}`}
              {value.width && value.height ? ` · ${value.width}×${value.height}` : ""}
              {kind === "pdf" && ` · ${t("flow.upload.pdfPages")}`}
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="secondary"
              icon={<RefreshCw />}
              onClick={() => inputRef.current?.click()}
            >
              {t("dropzone.replace")}
            </Button>
            <Button size="sm" variant="ghost" icon={<Trash2 />} onClick={() => onChange(null)}>
              {t("dropzone.remove")}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    void handle(e.dataTransfer.files[0]);
  };

  return (
    <div className="flex flex-col gap-2">
      <label
        htmlFor={id}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        data-testid="upload-target"
        className={cn(
          "group flex cursor-pointer flex-col items-center gap-4 rounded-lg border-2 border-dashed px-6 py-10 text-center transition-colors duration-150 sm:py-14",
          "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus",
          dragging
            ? "border-green bg-green-bg"
            : "border-border-strong/70 bg-sunken/60 hover:border-green hover:bg-green-bg/40",
          (errorText || invalid) && !dragging && "border-red/60",
        )}
      >
        {input}
        <span className="grid size-16 place-items-center rounded-2xl bg-surface text-green shadow-raised transition-transform group-hover:-translate-y-0.5">
          {busy ? <Spinner /> : <UploadCloud aria-hidden="true" className="size-8" />}
        </span>
        <span className="flex flex-col gap-1">
          <span className="text-lg font-bold text-fg">
            {busy ? t("flow.upload.reading") : t(`flow.upload.title.${kind}`)}
          </span>
          <span className="text-sm text-fg-muted">
            {t("flow.upload.or")}{" "}
            <span className="font-medium text-green underline underline-offset-4">
              {t("flow.upload.browse")}
            </span>
          </span>
        </span>
        <span id={`${id}-hint`} className="flex flex-wrap justify-center gap-1.5 text-xs">
          <span className="rounded-full bg-surface px-2.5 py-1 text-fg-muted">{FORMATS[kind]}</span>
          <span className="rounded-full bg-surface px-2.5 py-1 text-fg-muted">
            {t("flow.upload.maxSize")}
          </span>
          {kind === "video" && (
            <span className="rounded-full bg-surface px-2.5 py-1 text-fg-muted">
              {t("flow.upload.maxDuration", { s: MAX_VIDEO_SECONDS })}
            </span>
          )}
          {kind === "pdf" && (
            <span className="rounded-full bg-surface px-2.5 py-1 text-fg-muted">
              {t("flow.upload.pdfPages")}
            </span>
          )}
        </span>
      </label>
      {errorText && (
        <p id={`${id}-err`} role="alert" className="text-sm font-medium text-red">
          {errorText}
        </p>
      )}
    </div>
  );
}
