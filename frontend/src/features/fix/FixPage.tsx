// SALEEM Fix — الإصلاح الذكي (V2 upgrade §29, D178; CREATOR redesign D249). One guided path from a finding to a
// corrected version that is checked again: see what needs fixing → pick how to fix it (AI correction recommended,
// video edit, upload an edited version, or a replacement in the Studio) → choose the findings → generate → review the
// before/after, edit, and save it as a new version (its automated check starts at once). Media providers that are
// not configured are shown honestly, never simulated. Technical details (model, tokens, cost) stay folded.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  AlertTriangle,
  ArrowLeft,
  CircleCheck,
  Clapperboard,
  Film,
  Info,
  RefreshCw,
  Sparkles,
  Upload,
  Wand2,
} from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import {
  Badge,
  Button,
  Checkbox,
  Field,
  Page,
  Skeleton,
  Spinner,
  Textarea,
  toast,
} from "@/components/ui";
import { useI18n, type TKey } from "@/i18n";
import { useAuth } from "@/lib/api/auth";
import { useReport } from "@/lib/api/hooks";
import { usePromotion, pk } from "@/lib/api/promotions";
import { supabase } from "@/lib/supabase";
import {
  acceptJob,
  cancelJob,
  canFix,
  createJob,
  estimateJob,
  fixKeys,
  generateJob,
  useJobs,
  type CorrectionJob,
  type FixProposal,
} from "@/lib/api/fix";
import { groupFindings, type FindingGroup } from "@/features/reports/grouping";
import { usePreflightText } from "@/features/review/model";
import { CreatorLoop, useIsMobile } from "@/features/personal/creator";
import { MobileActionBar } from "@/components/layout/SiteShell";
import { cn } from "@/lib/utils";
import { MediaEditor, type RenderedMedia } from "./MediaEditor";

const PREFS = [
  "keep_product",
  "keep_brand",
  "keep_concept",
  "keep_duration",
  "keep_aspect_ratio",
  "keep_language",
] as const;

type Bundle = NonNullable<ReturnType<typeof useReport>["data"]>;
type Finding = Bundle["findings"][number];

/** Soft, readable surface used by every block of the Fix flow. */
function Panel({
  className,
  children,
  ...rest
}: { className?: string; children: ReactNode } & React.HTMLAttributes<HTMLElement>) {
  return (
    <section
      className={cn(
        "flex flex-col gap-4 rounded-[20px] border border-border bg-surface p-5 sm:p-6",
        className,
      )}
      {...rest}
    >
      {children}
    </section>
  );
}

const explain = (f: Finding, lang: string) =>
  ((lang === "en" ? f.explanation_en : f.explanation_ar) || f.explanation_ar || "").trim();

export function FixPage({ id }: { id: string }) {
  const { t, lang } = useI18n();
  const promo = usePromotion(id);
  const can = useQuery({ queryKey: fixKeys.can(id), queryFn: () => canFix(id) });
  const jobs = useJobs(id);
  const p = promo.data?.promotion;
  const current = p?.current_version_id ?? null;
  const report = useReport(current ?? "", Boolean(current));
  const [method, setMethod] = useState<"text" | null>(null);
  const qcPage = useQueryClient();
  const errPage = usePreflightText();
  const [mediaKey] = useState(() => crypto.randomUUID());
  const mediaJob = useMutation({
    mutationFn: () =>
      createJob(id, {
        findings: (report.data?.findings ?? []).map((f) => f.id),
        preferences: { media_only: true },
        instructions: "",
        key: mediaKey,
        method: "media_edit",
      }),
    onSuccess: () => void qcPage.invalidateQueries({ queryKey: fixKeys.jobs(id) }),
    onError: (e) => toast.error(errPage(e)),
  });

  if (promo.isPending || can.isPending || jobs.isPending)
    return (
      <Page className="flex flex-col gap-4">
        <Skeleton className="h-24 w-full rounded-[20px]" />
        <Skeleton className="h-64 w-full rounded-[20px]" />
      </Page>
    );
  if (!p) return null;
  const active = (jobs.data ?? []).find(
    (j) =>
      ["draft", "generating", "ready", "accepting", "failed"].includes(j.status) &&
      j.source_submission_id === current,
  );
  const groups = groupFindings(report.data?.findings ?? []);
  const stage: "choose" | "setup" | "generate" | "review" = active
    ? active.status === "ready" || active.status === "accepting"
      ? "review"
      : "generate"
    : method === "text" && report.data
      ? "setup"
      : "choose";
  const display = lang === "ar" ? "font-display" : "tracking-tight";

  return (
    <Page wide={stage === "review"} className="flex flex-col gap-6">
      <header className="flex flex-col gap-4">
        <Link
          to="/promotions/$id"
          params={{ id }}
          className="inline-flex max-w-full items-center gap-1.5 self-start rounded-full bg-sunken px-3 py-1 text-sm text-fg-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-green"
        >
          {t("me.fix.forAd")}
          <bdi className="truncate font-medium text-ink">{p.title}</bdi>
        </Link>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex flex-col gap-1.5">
            <h1 className={cn("flex items-center gap-2.5 text-3xl font-bold text-ink", display)}>
              <span className="grid size-10 place-items-center rounded-full bg-green-bg text-green">
                <Wand2 aria-hidden="true" className="size-5" />
              </span>
              {t("me.fix.title")}
            </h1>
            <p className="max-w-2xl text-fg-muted">{t(`me.fix.stage.${stage}` as TKey)}</p>
          </div>
          <CreatorLoop at="fix" className="max-sm:hidden" />
        </div>
      </header>

      {!can.data?.ok && !active && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-[16px] border border-amber/30 bg-amber-bg px-4 py-3 text-sm"
        >
          <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-amber-text" />
          <div>
            <p className="font-bold text-amber-text">{t("fix.unavailable")}</p>
            <ul className="mt-1 list-inside list-disc">
              {(can.data?.reasons ?? []).map((r) => (
                <li key={r}>{t(`fix.reason.${r}` as TKey)}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {active ? (
        <JobView job={active} promotionId={id} report={report.data ?? null} />
      ) : method === "text" && report.data ? (
        <Setup promotionId={id} report={report.data} onBack={() => setMethod(null)} />
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
          <Methods
            promotionId={id}
            enabled={Boolean(can.data?.ok)}
            onText={() => setMethod("text")}
            isVideo={report.data?.submission.kind === "video"}
            mediaEnabled={
              Boolean(can.data?.ok) &&
              report.data?.submission.kind === "video" &&
              Boolean(report.data?.mediaUrl)
            }
            onMedia={() => mediaJob.mutate()}
            mediaBusy={mediaJob.isPending}
          />
          <IssueSummary groups={groups} loading={report.isPending} lang={lang} />
        </div>
      )}
      <p className="flex items-start gap-2 text-xs leading-relaxed text-fg-muted">
        <Info aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
        {t("me.fix.disclaimer")}
      </p>
    </Page>
  );
}

/** «ما وجده الفحص»: the grouped findings of the current version, violations first, each in one plain sentence. */
function IssueSummary({
  groups,
  loading,
  lang,
}: {
  groups: FindingGroup<Finding>[];
  loading: boolean;
  lang: string;
}) {
  const { t } = useI18n();
  const v = groups.filter((g) => g.severity === "violation").length;
  const w = groups.length - v;
  return (
    <Panel
      aria-labelledby="fix-issues-title"
      className="max-lg:order-first lg:sticky lg:top-24"
      data-testid="fix-issues"
    >
      <div className="flex flex-col gap-1">
        <h2 id="fix-issues-title" className="font-bold text-ink">
          {t("me.fix.issuesTitle")}
        </h2>
        {!loading && (
          <p className="text-sm text-fg-muted">
            {groups.length ? t("me.findings", { v, w }) : t("me.fix.noIssues")}
          </p>
        )}
      </div>
      {loading ? (
        <Skeleton className="h-32" />
      ) : (
        <ol className="flex flex-col gap-2.5">
          {[...groups]
            .sort((a, b) => Number(b.severity === "violation") - Number(a.severity === "violation"))
            .map((g) => {
              const f = g.members[0]!;
              return (
                <li
                  key={g.key}
                  className="flex items-start gap-2.5 rounded-[14px] bg-sunken/60 p-3"
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "mt-1.5 size-2 shrink-0 rounded-full",
                      g.severity === "violation" ? "bg-red" : "bg-amber",
                    )}
                  />
                  <div className="flex min-w-0 flex-col gap-1">
                    <p className="text-sm leading-relaxed text-ink" dir="auto">
                      {explain(f, lang) || g.ruleCode}
                    </p>
                    <p className="flex flex-wrap items-center gap-1.5 text-xs text-fg-muted">
                      <Badge mono>{g.ruleCode}</Badge>
                      <span>
                        {g.severity === "violation" ? t("me.fix.violation") : t("me.fix.warning")}
                      </span>
                    </p>
                  </div>
                </li>
              );
            })}
        </ol>
      )}
    </Panel>
  );
}

function Methods({
  promotionId,
  enabled,
  onText,
  isVideo,
  mediaEnabled,
  onMedia,
  mediaBusy,
}: {
  promotionId: string;
  enabled: boolean;
  onText: () => void;
  isVideo: boolean;
  mediaEnabled: boolean;
  onMedia: () => void;
  mediaBusy: boolean;
}) {
  const { t } = useI18n();
  const others: { key: string; icon: ReactNode; title: string; body: string; action: ReactNode }[] =
    [
      ...(isVideo
        ? [
            {
              key: "media",
              icon: <Film />,
              title: t("me.fix.m.media.title"),
              body: t("me.fix.m.media.body"),
              action: (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!mediaEnabled}
                  loading={mediaBusy}
                  onClick={onMedia}
                  data-testid="fix-media-start"
                >
                  {t("me.fix.m.media.cta")}
                </Button>
              ),
            },
          ]
        : []),
      {
        key: "manual",
        icon: <Upload />,
        title: t("me.fix.m.manual.title"),
        body: t("me.fix.m.manual.body"),
        action: (
          <Button asChild size="sm" variant="secondary">
            <Link to="/new" search={{ promotion: promotionId }}>
              {t("me.fix.m.manual.cta")}
            </Link>
          </Button>
        ),
      },
      {
        key: "replacement",
        icon: <Clapperboard />,
        title: t("me.fix.m.replacement.title"),
        body: t("me.fix.m.replacement.body"),
        // D207: a replacement ad is built in SALEEM AI Studio and saved as a new version of this advertisement.
        action: enabled ? (
          <Button asChild size="sm" variant="secondary">
            <Link to="/studio" search={{ from: promotionId }} data-testid="fix-replacement-start">
              {t("me.fix.m.replacement.cta")}
            </Link>
          </Button>
        ) : (
          <Button size="sm" disabled variant="secondary">
            {t("me.fix.m.replacement.cta")}
          </Button>
        ),
      },
    ];
  return (
    <div className="flex flex-col gap-4" data-testid="fix-methods">
      {/* The recommended way, first and largest. */}
      <section className="relative overflow-hidden rounded-[24px] border border-green/30 bg-[linear-gradient(160deg,var(--green-bg),var(--surface))] p-6 sm:p-7">
        <div className="flex flex-col gap-4">
          <Badge variant="green" className="self-start gap-1">
            <Sparkles aria-hidden="true" className="size-3" />
            {t("me.fix.recommended")}
          </Badge>
          <div className="flex flex-col gap-1.5">
            <h2 className="text-xl font-bold text-ink">{t("me.fix.m.text.title")}</h2>
            <p className="max-w-xl leading-relaxed text-fg-muted">{t("me.fix.m.text.body")}</p>
          </div>
          <ul className="flex flex-col gap-1.5 text-sm text-ink">
            {(["p1", "p2", "p3"] as const).map((k) => (
              <li key={k} className="flex items-start gap-2">
                <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-green" />
                {t(`me.fix.m.text.${k}` as TKey)}
              </li>
            ))}
          </ul>
          <Button
            size="lg"
            icon={<Wand2 />}
            disabled={!enabled}
            onClick={onText}
            className="self-start"
            data-testid="fix-text-start"
          >
            {t("me.fix.m.text.cta")}
          </Button>
        </div>
      </section>

      <div className="flex flex-col gap-2">
        <h2 className="px-1 text-sm font-bold text-fg-muted">{t("me.fix.otherWays")}</h2>
        <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-[20px] border border-border bg-surface">
          {others.map((o) => (
            <li
              key={o.key}
              className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:gap-4 sm:px-5"
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-sunken text-ink [&_svg]:size-5">
                {o.icon}
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="font-bold text-ink">{o.title}</span>
                <span className="text-sm leading-relaxed text-fg-muted">{o.body}</span>
              </span>
              {o.action}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Setup({
  promotionId,
  report,
  onBack,
}: {
  promotionId: string;
  report: Bundle;
  onBack: () => void;
}) {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const errText = usePreflightText();
  const groups = useMemo(() => groupFindings(report.findings), [report.findings]);
  const [picked, setPicked] = useState<Set<string>>(
    () => new Set(groups.filter((g) => g.severity === "violation").map((g) => g.key)),
  );
  const [prefs, setPrefs] = useState<Record<string, boolean>>(
    Object.fromEntries(PREFS.map((x) => [x, true])),
  );
  const [instructions, setInstructions] = useState("");
  const [key] = useState(() => crypto.randomUUID());
  const create = useMutation({
    mutationFn: () =>
      createJob(promotionId, {
        findings: groups
          .filter((g) => picked.has(g.key))
          .flatMap((g) => g.members.map((m) => m.id)),
        preferences: prefs,
        instructions,
        key,
      }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: fixKeys.jobs(promotionId) }),
    onError: (e) => toast.error(errText(e)),
  });
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5" data-testid="fix-setup">
      <Panel>
        <div className="flex flex-col gap-1">
          <h2 className="font-bold text-ink">{t("me.fix.setup.title")}</h2>
          <p className="text-sm text-fg-muted">{t("me.fix.setup.body")}</p>
        </div>
        <ul className="flex flex-col gap-2">
          {groups.map((g) => {
            const f = g.members[0]!;
            const on = picked.has(g.key);
            return (
              <li
                key={g.key}
                className={cn(
                  "rounded-[14px] border p-3 transition-colors",
                  on ? "border-green/40 bg-green-bg/40" : "border-border",
                )}
              >
                <Checkbox
                  checked={on}
                  onChange={(e) =>
                    setPicked((s) => {
                      const n = new Set(s);
                      if (e.target.checked) n.add(g.key);
                      else n.delete(g.key);
                      return n;
                    })
                  }
                  label={explain(f, lang) || g.ruleCode}
                />
                <p
                  className="ms-7 mt-1 flex flex-wrap items-center gap-1.5 text-xs text-fg-muted"
                  dir="auto"
                >
                  <Badge mono>{g.ruleCode}</Badge>
                  {f.evidence_text && (
                    <span className="line-clamp-1">«{f.evidence_text.slice(0, 120)}»</span>
                  )}
                </p>
              </li>
            );
          })}
        </ul>
      </Panel>

      <Panel>
        <Field
          label={t("fix.setup.instructions")}
          optional
          optionalLabel={t("common.optional")}
          hint={t("fix.setup.instructionsHint")}
        >
          <Textarea
            rows={3}
            value={instructions}
            maxLength={3000}
            onChange={(e) => setInstructions(e.target.value)}
            dir="auto"
          />
        </Field>
        <details className="group">
          <summary className="cursor-pointer list-none text-sm font-medium text-green [&::-webkit-details-marker]:hidden">
            {t("me.fix.setup.keep")}
          </summary>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {PREFS.map((k) => (
              <Checkbox
                key={k}
                label={t(`fix.pref.${k}` as TKey)}
                checked={prefs[k]}
                onChange={(e) => setPrefs((x) => ({ ...x, [k]: e.target.checked }))}
              />
            ))}
          </div>
        </details>
      </Panel>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" onClick={onBack}>
          {t("common.back")}
        </Button>
        <Button
          size="lg"
          icon={<Wand2 />}
          disabled={picked.size === 0}
          loading={create.isPending}
          onClick={() => create.mutate()}
          data-testid="fix-setup-next"
        >
          {t("me.fix.setup.next", { n: picked.size })}
        </Button>
      </div>
    </div>
  );
}

function JobView({
  job,
  promotionId,
  report,
}: {
  job: CorrectionJob;
  promotionId: string;
  report: Bundle | null;
}) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const errText = usePreflightText();
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: fixKeys.jobs(promotionId) });
    void qc.invalidateQueries({ queryKey: fixKeys.can(promotionId) });
  };
  const est = useQuery({
    queryKey: fixKeys.estimate(job.id),
    queryFn: () => estimateJob(job.id),
    enabled: job.status === "draft" || job.status === "failed",
  });
  const gen = useMutation({
    mutationFn: () => generateJob(job.id),
    onSettled: refresh,
    onError: (e) =>
      toast.error(
        t(`fix.error.${(e as Error).message.replace(/^code:/, "")}` as TKey) || errText(e),
      ),
  });
  const cancel = useMutation({ mutationFn: () => cancelJob(job.id), onSuccess: refresh });

  if (job.status === "generating")
    return (
      <Panel className="mx-auto w-full max-w-2xl items-center py-12 text-center" role="status">
        <span className="grid size-14 place-items-center rounded-full bg-green-bg text-green">
          <Spinner className="size-6" />
        </span>
        <p className="text-lg font-bold">{t("me.fix.generating")}</p>
        <p className="text-sm text-fg-muted">{t("me.fix.generatingBody")}</p>
      </Panel>
    );
  if (job.status === "ready" || job.status === "accepting")
    return (
      <Review
        job={job}
        promotionId={promotionId}
        report={report}
        onCancel={() => cancel.mutate()}
      />
    );

  const e = est.data;
  const media = job.method === "media_edit";
  return (
    <Panel className="mx-auto w-full max-w-2xl gap-5" data-testid="fix-confirm">
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-bold text-ink">{t("me.fix.confirm.title")}</h2>
        <p className="text-fg-muted">{t("me.fix.confirm.body")}</p>
      </div>
      {job.status === "failed" && job.error_code && (
        <p
          role="alert"
          className="flex items-center gap-2 rounded-[14px] bg-red-bg px-3 py-2.5 text-sm text-red"
        >
          <AlertTriangle aria-hidden="true" className="size-4 shrink-0" />
          {t(`fix.error.${job.error_code}` as TKey)}
        </p>
      )}
      {est.isPending ? (
        <Skeleton className="h-12 w-full" />
      ) : e?.quota ? (
        <p className="flex items-center gap-2 rounded-[14px] bg-sunken px-4 py-3 text-sm">
          <Sparkles aria-hidden="true" className="size-4 shrink-0 text-green" />
          {t("me.fix.confirm.quota", { remaining: e.quota.remaining, limit: e.quota.limit })}
        </p>
      ) : null}
      {e && !e.text_provider_configured && !media && (
        <p
          role="status"
          className="rounded-[14px] border border-amber/30 bg-amber-bg px-3 py-2.5 text-sm"
        >
          {t("fix.confirm.notConfigured")}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="lg"
          icon={<Sparkles />}
          loading={gen.isPending}
          disabled={!e?.text_provider_configured || job.attempts >= 3 || gen.isPending}
          onClick={() => gen.mutate()}
          data-testid="fix-generate"
        >
          {job.status === "failed"
            ? t("fix.confirm.retry", { n: 3 - job.attempts })
            : t("me.fix.confirm.generate")}
        </Button>
        <Button variant="ghost" loading={cancel.isPending} onClick={() => cancel.mutate()}>
          {t("fix.cancel")}
        </Button>
      </div>
      {e && (
        <details className="border-t border-border pt-3 text-sm">
          <summary className="cursor-pointer text-fg-muted">{t("me.fix.technical")}</summary>
          <dl className="mt-3 grid gap-2 sm:grid-cols-3">
            <div className="rounded-[12px] bg-sunken p-3">
              <dt className="text-xs text-fg-muted">{t("fix.confirm.model")}</dt>
              <dd className="font-medium" dir="ltr">
                {e.estimate.model}
              </dd>
            </div>
            <div className="rounded-[12px] bg-sunken p-3">
              <dt className="text-xs text-fg-muted">{t("fix.confirm.tokens")}</dt>
              <dd className="tabular font-medium">
                ≈ {e.estimate.inputTokens + e.estimate.outputTokens}
              </dd>
            </div>
            <div className="rounded-[12px] bg-sunken p-3">
              <dt className="text-xs text-fg-muted">{t("fix.confirm.cost")}</dt>
              <dd className="tabular font-medium">
                {e.estimate.usd == null
                  ? t("fix.confirm.costUnknown")
                  : `≈ $${e.estimate.usd.toFixed(4)}`}
              </dd>
            </div>
          </dl>
          <p className="mt-2 text-xs text-fg-muted">{t("fix.confirm.body")}</p>
        </details>
      )}
    </Panel>
  );
}

function Review({
  job,
  promotionId,
  report,
  onCancel,
}: {
  job: CorrectionJob;
  promotionId: string;
  report: Bundle | null;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const { user } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const mobile = useIsMobile();
  const errText = usePreflightText();
  const proposal = job.edited_proposal ?? job.proposal!;
  const [caption, setCaption] = useState(proposal.caption);
  const [script, setScript] = useState(proposal.script);
  const original = report?.submission;
  const originalScript =
    (report?.transcript ?? []).map((s) => s.text).join(" ") || original?.text_content || "";
  const [media, setMedia] = useState<RenderedMedia | null>(null);
  const canEditMedia = original?.kind === "video" && Boolean(report?.mediaUrl);
  const accept = useMutation({
    mutationFn: async () => {
      const { data: src } = await supabase
        .from("submissions")
        .select(
          "platform, product_category, is_paid_ad, has_written_contract, mawthooq_license_no, title, org_id, campaign_id",
        )
        .eq("id", job.source_submission_id)
        .single();
      const edited: FixProposal = { ...proposal, caption, script };
      return acceptJob(
        job,
        edited,
        {
          userId: user!.id,
          title: src?.title ?? "",
          platform: src!.platform,
          productCategory: src!.product_category,
          isPaidAd: Boolean(src?.is_paid_ad),
          hasWrittenContract: Boolean(src?.has_written_contract),
          aiUsed: true,
          licenseNo: src?.mawthooq_license_no ?? "",
          promotionId,
          orgId: src?.org_id ?? null,
          campaignId: null,
        },
        media,
      );
    },
    onSuccess: () => {
      toast.success(t("fix.review.acceptedToast"));
      void qc.invalidateQueries({ queryKey: pk.promotion(promotionId) });
      void qc.invalidateQueries({ queryKey: fixKeys.jobs(promotionId) });
      void qc.invalidateQueries({ queryKey: ["personal"] });
      void navigate({ to: "/promotions/$id", params: { id: promotionId } });
    },
    onError: (e) => toast.error(errText(e)),
  });
  const plan = job.plan ?? [];
  const human = plan.filter((x) => x.human_evidence_required || !x.ai_can_fix);
  return (
    <div className="flex flex-col gap-5 pb-24" data-testid="fix-review">
      {
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel className="bg-sunken/40">
            <h2 className="flex items-center gap-2 text-sm font-bold text-fg-muted">
              {t("me.fix.review.before")}
            </h2>
            <Block label={t("fix.review.caption")}>
              <p className="text-sm whitespace-pre-wrap text-fg-muted" dir="auto">
                {original?.caption || "—"}
              </p>
            </Block>
            <Block label={t("fix.review.script")}>
              <p className="text-sm whitespace-pre-wrap text-fg-muted" dir="auto">
                {originalScript || "—"}
              </p>
            </Block>
          </Panel>
          <Panel className="border-green/40 shadow-[0_12px_32px_-24px_rgb(11_110_79/0.6)]">
            <h2 className="flex items-center gap-2 text-sm font-bold text-green">
              <Sparkles aria-hidden="true" className="size-4" />
              {t("me.fix.review.after")}
              <span className="font-normal text-fg-muted">· {t("fix.review.editable")}</span>
            </h2>
            <Field label={t("fix.review.caption")}>
              <Textarea
                rows={3}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                dir="auto"
                disabled={job.status !== "ready"}
              />
            </Field>
            <Field label={t("fix.review.script")}>
              <Textarea
                rows={6}
                value={script}
                onChange={(e) => setScript(e.target.value)}
                dir="auto"
                disabled={job.status !== "ready"}
              />
            </Field>
            {proposal.disclosures.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {proposal.disclosures.map((d) => (
                  <Badge key={d} variant="green">
                    {d}
                  </Badge>
                ))}
              </div>
            )}
          </Panel>
        </div>
      }

      {(proposal.changes.length > 0 || plan.length > 0) && (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {proposal.changes.length > 0 && (
            <Panel>
              <h2 className="font-bold text-ink">{t("me.fix.review.changes")}</h2>
              <ul className="flex flex-col gap-3 text-sm">
                {proposal.changes.map((c, i) => (
                  <li
                    key={i}
                    className="flex flex-col gap-1.5 rounded-[14px] border border-border p-3"
                  >
                    <del className="text-red decoration-red/60" dir="auto">
                      <span className="sr-only">{t("fix.review.removed")}: </span>
                      {c.before}
                    </del>
                    <ins className="font-medium text-green no-underline" dir="auto">
                      <span className="sr-only">{t("fix.review.added")}: </span>
                      {c.after}
                    </ins>
                    <span className="text-xs text-fg-muted" dir="auto">
                      {c.reason_ar}
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          {plan.length > 0 && (
            <Panel>
              <h2 className="font-bold text-ink">{t("me.fix.review.plan")}</h2>
              <ol className="flex flex-col gap-3">
                {plan.map((x, i) => (
                  <li
                    key={i}
                    className="flex flex-col gap-1.5 border-b border-border pb-3 last:border-0 last:pb-0"
                  >
                    <p className="text-sm font-medium text-ink" dir="auto">
                      {x.problem_ar}
                    </p>
                    <p className="flex items-start gap-1.5 text-sm text-fg-muted" dir="auto">
                      <ArrowLeft
                        aria-hidden="true"
                        className="mt-1 size-3.5 shrink-0 text-green ltr:rotate-180"
                      />
                      {x.correction_ar}
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {x.ai_can_fix ? (
                        <Badge variant="green">{t("fix.review.aiCan")}</Badge>
                      ) : (
                        <Badge variant="amber">{t("me.fix.review.youNeeded")}</Badge>
                      )}
                      {x.media_edit_needed && <Badge>{t("fix.review.mediaEdit")}</Badge>}
                      {x.voiceover_needed && <Badge>{t("fix.review.voiceover")}</Badge>}
                      {x.human_evidence_required && (
                        <Badge variant="outline">{t("fix.review.evidence")}</Badge>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
              {human.length > 0 && (
                <p
                  role="note"
                  className="rounded-[14px] bg-amber-bg px-3 py-2.5 text-sm text-amber-text"
                >
                  {t("me.fix.review.humanNote", { n: human.length })}
                </p>
              )}
            </Panel>
          )}
        </div>
      )}

      {proposal.limitations.length > 0 && (
        <details className="rounded-[20px] border border-border bg-surface p-5 text-sm">
          <summary className="cursor-pointer font-bold text-ink">
            {t("fix.review.limitations")}
          </summary>
          <ul className="mt-2 list-inside list-disc text-fg-muted">
            {proposal.limitations.map((l, i) => (
              <li key={i} dir="auto">
                {l}
              </li>
            ))}
          </ul>
        </details>
      )}

      {canEditMedia && (
        <MediaEditor
          sourceUrl={report!.mediaUrl!}
          duration={
            Number(original?.duration_seconds) ||
            Math.max(1, ...(report?.transcript ?? []).map((s) => s.end))
          }
          findings={(report?.findings ?? []).filter(
            (f) => !job.selected_finding_ids.length || job.selected_finding_ids.includes(f.id),
          )}
          script={script}
          lang={/[؀-ۿ]/.test(script) ? "ar" : "en"}
          onRendered={setMedia}
        />
      )}

      {/* Save bar: the corrected version is saved and checked again in one step (the shell's action bar on a phone). */}
      {mobile ? (
        <MobileActionBar>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={onCancel}>
              {t("fix.review.discard")}
            </Button>
            <Button
              block
              icon={<CircleCheck />}
              loading={accept.isPending}
              disabled={job.status !== "ready" || !(caption.trim() || script.trim())}
              onClick={() => accept.mutate()}
              data-testid="fix-accept"
            >
              {media ? t("me.fix.review.saveVideo") : t("me.fix.review.save")}
            </Button>
          </div>
        </MobileActionBar>
      ) : (
        <div className="sticky bottom-3 z-10 flex flex-col gap-3 rounded-[20px] border border-border bg-surface/95 p-4 shadow-[0_18px_40px_-20px_rgb(7_33_26/0.45)] backdrop-blur sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <p className="flex items-start gap-2 text-sm text-ink">
            <RefreshCw aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-green" />
            {media ? t("me.fix.review.saveVideoBody") : t("me.fix.review.saveBody")}
          </p>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Button variant="ghost" onClick={onCancel}>
              {t("fix.review.discard")}
            </Button>
            <Button
              icon={<CircleCheck />}
              loading={accept.isPending}
              disabled={job.status !== "ready" || !(caption.trim() || script.trim())}
              onClick={() => accept.mutate()}
              data-testid="fix-accept"
            >
              {media ? t("me.fix.review.saveVideo") : t("me.fix.review.save")}
            </Button>
          </div>
        </div>
      )}
      {job.model && (
        <p className="text-xs text-fg-muted">
          {t("fix.review.meta", {
            model: job.model ?? "—",
            cost:
              job.usage?.cost_usd != null
                ? `$${Number(job.usage.cost_usd).toFixed(4)}`
                : t("fix.confirm.costUnknown"),
          })}
        </p>
      )}
    </div>
  );
}

function Block({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-medium text-fg-muted">{label}</span>
      <div className="min-h-12 rounded-[12px] bg-surface p-3">{children}</div>
    </div>
  );
}
