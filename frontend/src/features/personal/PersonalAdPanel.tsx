import { Link } from "@tanstack/react-router";
import { AlertTriangle, Download, Info, RefreshCw, Wand2 } from "lucide-react";
import { useState } from "react";
import { Button, Dialog, toast } from "@/components/ui";
import { fileGone } from "@/features/reports/model";
import { useI18n } from "@/i18n";
import { signMedia, type ReportBundle } from "@/lib/api/data";
import type { Promotion, VersionSummary } from "@/lib/api/promotions";
import { CreatorLoop, personalResult, useRecheck, type LoopStage } from "./creator";

/**
 * D211/D213, CREATOR redesign (D249): what a personal advertisement offers instead of the enterprise review workflow
 * — one strip that says where the ad stands in the loop (check → understand → fix → re-check) and offers the action
 * that moves it forward: fix it, check it again, or download it. No approval exists here: results are automated
 * advice, and unresolved findings are shown before a download, never hidden.
 */
export function PersonalAdPanel({
  promotion: p,
  latest,
  report,
  notStarted = false,
}: {
  promotion: Promotion;
  latest: VersionSummary | null;
  report: ReportBundle | undefined;
  /** The version is saved but its check was never started. */
  notStarted?: boolean;
}) {
  const { t, lang } = useI18n();
  const recheck = useRecheck();
  const [confirmDownload, setConfirmDownload] = useState(false);
  const unresolved = (report?.findings ?? []).filter(
    (f) =>
      (f.severity === "violation" || f.severity === "warning") &&
      !["resolved", "dismissed", "not_required", "corrected"].includes(String(f.status)),
  );
  const r = personalResult({ current: latest });
  const done = latest?.status === "done";
  const gone = Boolean(latest && fileGone(latest));
  const needsFix = r.key === "needs_fixes" || r.key === "review";
  const stage: LoopStage =
    r.key === "running" || r.key === "unchecked" || r.key === "failed" || r.key === "none"
      ? "check"
      : needsFix
        ? "fix"
        : "understand";
  const download = async () => {
    setConfirmDownload(false);
    const s = report?.submission;
    try {
      let blob: Blob;
      let name = (p.title || "saleem-ad").replace(/[\\/:*?"<>|]+/g, " ").trim();
      // An uploaded clip: a fresh address, never the text in its place when the address is late or has expired.
      const upload = report?.unsigned?.file ? report.unsigned : null;
      const mediaUrl = upload ? (await signMedia(upload)).mediaUrl : report?.mediaUrl;
      if (upload && !mediaUrl) throw new Error("download");
      if (mediaUrl) {
        blob = await fetch(mediaUrl).then((res) => {
          if (!res.ok) throw new Error("download");
          return res.blob();
        });
        const ext = blob.type.includes("webm")
          ? "webm"
          : blob.type.includes("mp4")
            ? "mp4"
            : blob.type.split("/")[1] || "bin";
        name = `${name}.${ext}`;
      } else {
        blob = new Blob([[s?.text_content, s?.caption].filter(Boolean).join("\n\n")], {
          type: "text/plain;charset=utf-8",
        });
        name = `${name}.txt`;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch {
      toast.error(t("personalAd.downloadFailed"));
    }
  };
  const lead = needsFix
    ? t("me.ad.leadFix", { n: unresolved.length })
    : r.key === "ready"
      ? t("me.ad.leadReady")
      : r.key === "failed"
        ? t(gone ? "flow.processing.fileDeletedHint" : "me.ad.leadFailed")
        : notStarted
          ? t("me.ad.leadUnchecked")
          : t("me.ad.leadRunning");

  return (
    <section
      className="flex flex-col gap-4 rounded-[20px] border border-border bg-surface p-5"
      data-testid="personal-ad-panel"
      aria-labelledby="personal-ad-title"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-col gap-2">
          <h2 id="personal-ad-title" className="font-bold text-ink">
            {lead}
          </h2>
          <CreatorLoop at={stage} />
        </div>
        <div className="flex flex-wrap gap-2">
          {needsFix && (
            <Button asChild icon={<Wand2 />} data-testid="personal-fix">
              <Link to="/promotions/$id/fix" params={{ id: p.id }}>
                {t("me.ad.fix")}
              </Link>
            </Button>
          )}
          {(done || r.key === "failed") && !gone && latest && (
            <Button
              variant="secondary"
              icon={<RefreshCw />}
              loading={recheck.isPending}
              onClick={() =>
                r.key === "failed"
                  ? recheck.mutate({ versionId: latest.id, mode: "retry" })
                  : toast.message(t("me.action.recheckSame"))
              }
              data-testid="personal-reanalyze"
            >
              {t("personalAd.reanalyze")}
            </Button>
          )}
          {latest && (
            <Button
              variant={needsFix ? "ghost" : r.key === "ready" ? "primary" : "secondary"}
              icon={<Download />}
              onClick={() => (unresolved.length ? setConfirmDownload(true) : void download())}
              data-testid="personal-download"
            >
              {t("personalAd.download")}
            </Button>
          )}
        </div>
      </div>
      <p
        className="flex items-start gap-2 border-t border-border pt-3 text-xs leading-relaxed text-fg-muted"
        data-testid="personal-advisory"
      >
        <Info aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
        {t("personalAd.advisory")}
      </p>

      <Dialog
        open={confirmDownload}
        onOpenChange={setConfirmDownload}
        title={t("personalAd.downloadWarnTitle")}
        description={t("personalAd.downloadWarnBody", { n: unresolved.length })}
      >
        <div className="flex flex-col gap-4" data-testid="download-warning">
          <ul className="flex max-h-48 flex-col gap-1.5 overflow-y-auto text-sm">
            {unresolved.slice(0, 8).map((f) => (
              <li key={f.id} className="flex items-start gap-2">
                <AlertTriangle
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0 text-amber-text"
                />
                <span>
                  <bdi className="font-medium">{f.rule_code}</bdi> —{" "}
                  {(lang === "en" ? f.explanation_en : f.explanation_ar) ?? f.explanation_ar ?? ""}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-xs leading-relaxed text-fg-muted">
            {t("personalAd.downloadWarnNote")}
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            {needsFix ? (
              <Button asChild variant="ghost">
                <Link to="/promotions/$id/fix" params={{ id: p.id }}>
                  {t("personalAd.fixFirst")}
                </Link>
              </Button>
            ) : (
              <Button variant="ghost" onClick={() => setConfirmDownload(false)}>
                {t("personalAd.fixFirst")}
              </Button>
            )}
            <Button onClick={() => void download()} data-testid="download-anyway">
              {t("personalAd.downloadAnyway")}
            </Button>
          </div>
        </div>
      </Dialog>
    </section>
  );
}
