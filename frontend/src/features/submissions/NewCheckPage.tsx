// New advertisement (FLOW redesign, D249). Three calm steps instead of a four-tab form:
//   1 «the ad»     — what kind of content, a large upload area with real previews (or the post text), the caption;
//   2 «details»    — where it is published and what it is (individuals: sector, use, platform; organisations:
//                    workspace, campaign, product and channels through ContextFields), declarations, an optional name;
//   3 «review»     — the ad as it will be checked, notes before spending an analysis, consent, one primary action, and
//                    an in-place «preparing your ad» progress while the browser extracts frames and uploads.
// Everything the four-step wizard did is kept: wizard.ts logic (product-driven defaults, conflicts, one paid flag,
// channels → platform), new versions and re-checks, partner uploads, draft recovery (fields only), plan limits
// (file size and clip length in lib/media, quota and clip_too_long from the server) and every error message.
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  FileImage,
  FileText,
  FileType2,
  FileVideo,
  Info,
  Lock,
  Pencil,
  RefreshCw,
  ScanSearch,
  Sparkles,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { MobileActionBar } from "@/components/layout/MobileActionBar";
import {
  Button,
  Checkbox,
  Field,
  Input,
  Page,
  Select,
  Spinner,
  Switch,
  Textarea,
  toast,
} from "@/components/ui";
import { useI18n, type TKey } from "@/i18n";
import { useAuth } from "@/lib/api/auth";
import {
  ApiError,
  CATEGORIES,
  PLATFORMS,
  createSubmission,
  fetchSubmission,
  type Platform,
  type ProductCategory,
  type SubmissionKind,
} from "@/lib/api/data";
import { useProfile } from "@/lib/api/hooks";
import { errorCode, fetchMyOrgs, fetchOrgCampaigns } from "@/lib/api/features";
import {
  createPromotion,
  dbErrorCode,
  FINANCIAL_SECTORS,
  deleteEmptyPromotion,
  useOrgSettings,
  usePromotion,
  useProducts,
} from "@/lib/api/promotions";
import { ContextFields } from "@/features/promotions/ContextFields";
import { emptyContext, type ContextValue } from "@/features/promotions/model";
import { useOrgPicker } from "@/features/libraries/orgPicker";
import { useUsage } from "@/features/settings/UsageMeter";
import type { InspectedMedia } from "@/lib/media";
import { prepareMedia } from "@/lib/prepare";
import { cn } from "@/lib/utils";
import { UploadArea } from "./UploadArea";
import {
  STEPS,
  categoryFor,
  clampStep,
  clearDraft,
  conflicts as findConflicts,
  defaultCommunication,
  loadDraft,
  personalCategory,
  platformFromChannels,
  saveDraft,
  showsCreatorFields,
  stepErrors,
  type Draft,
} from "./wizard";

type Stage = "hashing" | "extracting" | "uploading" | "saving";
type FieldError = "file" | "text" | "channels" | "consent";

/** D213: the sectors an individual chooses from (the analysis also detects sectors from the content itself). */
const PERSONAL_SECTORS = [
  "banking",
  "capital_market",
  "cosmetics",
  "food_beverage",
  "healthcare",
  "tourism",
  "ecommerce",
  "retail",
  "real_estate",
  "general",
  "other",
] as const;

const KINDS: { kind: SubmissionKind; icon: ReactNode }[] = [
  { kind: "video", icon: <FileVideo aria-hidden="true" /> },
  { kind: "image", icon: <FileImage aria-hidden="true" /> },
  { kind: "text", icon: <FileText aria-hidden="true" /> },
  { kind: "pdf", icon: <FileType2 aria-hidden="true" /> },
];

/** What SALEEM reads for each kind of content (side panel). */
const CHECKS: Record<SubmissionKind, TKey[]> = {
  video: [
    "newCheck.sideSpeech",
    "newCheck.sideVisuals",
    "newCheck.sideCaption",
    "newCheck.sideDisclosure",
  ],
  image: [
    "flow.new.side.imageText",
    "flow.new.side.imageVisual",
    "newCheck.sideCaption",
    "newCheck.sideDisclosure",
  ],
  text: ["flow.new.side.textClaims", "newCheck.sideCaption", "newCheck.sideDisclosure"],
  pdf: ["flow.new.side.pdfPages", "newCheck.sideClaims", "newCheck.sideDisclosure"],
};

const STAGES: Stage[] = ["hashing", "extracting", "uploading", "saving"];

export function NewCheckPage() {
  const { t, lang, formatBytes } = useI18n();
  const { user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const {
    parent: parentId,
    org: orgParam,
    campaign: campaignParam,
    promotion: promotionParam,
  } = useSearch({ from: "/_app/new" });
  const target = usePromotion(promotionParam ?? "", Boolean(promotionParam));
  const orgs = useQuery({ queryKey: ["orgs"], queryFn: fetchMyOrgs });
  const [orgId, setOrgId] = useState<string>(orgParam ?? "");
  const active = useOrgPicker();
  const [orgPicked, setOrgPicked] = useState(Boolean(orgParam));
  // Item 15: follow the workspace picker only once it has settled (while it resolves it reported a transient org,
  // which saved a personal ad into an organisation); then personal resolves to no org.
  useEffect(() => {
    if (orgPicked || promotionParam || !active.ready || orgs.isPending) return;
    setOrgId(active.orgId && orgs.data?.some((o) => o.id === active.orgId) ? active.orgId : "");
  }, [orgPicked, promotionParam, active.ready, active.orgId, orgs.isPending, orgs.data]);
  const [campaignId, setCampaignId] = useState<string>(campaignParam ?? "");
  // PERF FLOW-1: only the campaigns are needed here (fetchOrg ran 5 queries, including 200 submissions).
  const orgCampaigns = useQuery({
    queryKey: ["org", orgId, "campaigns"],
    queryFn: () => fetchOrgCampaigns(orgId),
    enabled: Boolean(orgId),
  });
  const profile = useProfile(user?.id);
  const usage = useUsage();
  const parent = useQuery({
    queryKey: ["submission", parentId],
    queryFn: () => fetchSubmission(parentId!),
    enabled: Boolean(parentId),
  });

  const [step, setStep] = useState(0);
  const [kind, setKind] = useState<SubmissionKind>("video");
  const [media, setMedia] = useState<InspectedMedia | null>(null);
  const [text, setText] = useState("");
  const [caption, setCaption] = useState("");
  const [title, setTitle] = useState("");
  const [platform, setPlatform] = useState<Platform>("snapchat");
  const [category, setCategory] = useState<ProductCategory>("other");
  const [isPaidAd, setIsPaidAd] = useState(true);
  const [hasContract, setHasContract] = useState(false);
  const [aiUsed, setAiUsed] = useState(false);
  const [license, setLicense] = useState("");
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<FieldError[]>([]);
  const [context, setContext] = useState<ContextValue | null>(null);
  const [commTouched, setCommTouched] = useState(false);
  const [restored, setRestored] = useState<Draft | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const topRef = useRef<HTMLDivElement>(null);
  const settings = useOrgSettings(orgId || null);
  const products = useProducts(orgId || null);
  const myRole = orgs.data
    ?.find((o) => o.id === orgId)
    ?.org_members.find((m) => m.user_id === user?.id)?.role;
  const withContext =
    Boolean(orgId) && !promotionParam && myRole !== undefined && myRole !== "reviewer";
  const orgSector = settings.data?.sector ?? null;
  const product = useMemo(
    () => (products.data ?? []).find((p) => p.id === context?.productId) ?? null,
    [products.data, context?.productId],
  );
  const addingVersion = Boolean(promotionParam);
  // D213: a new advertisement in the personal workspace — its sector and publication context. Every supported
  // regulatory authority is considered automatically; the user never selects or excludes authorities.
  const personalNew = !orgId && !promotionParam && !parentId;
  const [pSector, setPSector] = useState<string>("other");
  const [pUse, setPUse] = useState<"own" | "sponsored" | "personal">("own");
  const pCommunication =
    pUse === "sponsored"
      ? "creator_sponsored"
      : FINANCIAL_SECTORS.has(pSector)
        ? "financial_promotion"
        : "general_commercial";
  useEffect(() => {
    if (pUse === "personal") setIsPaidAd(false);
    if (pUse === "sponsored") setIsPaidAd(true);
  }, [pUse]);
  // An individual chooses a sector once; the content category follows it.
  useEffect(() => {
    if (personalNew) setCategory(personalCategory(pSector));
  }, [personalNew, pSector]);

  // The page owns the preview URL (shown in the upload area, the side preview and the summary).
  useEffect(
    () => () => {
      if (media?.previewUrl) URL.revokeObjectURL(media.previewUrl);
    },
    [media],
  );

  useEffect(() => {
    if (!withContext) {
      setContext(null);
      return;
    }
    // D179: the communication type follows the product, never the organisation sector alone.
    setContext((c) => c ?? emptyContext(defaultCommunication(null, orgSector)));
  }, [withContext, orgSector]);
  // Product chosen → sensible defaults (unless the user already chose a communication type).
  useEffect(() => {
    if (!product) return;
    const cat = categoryFor(product);
    if (cat) setCategory(cat);
    if (!commTouched)
      setContext((c) =>
        c ? { ...c, communicationType: defaultCommunication(product, orgSector) } : c,
      );
  }, [product, commTouched, orgSector]);
  // One paid flag: the context mirrors the version's declaration.
  useEffect(() => {
    setContext((c) => (c && c.isPaid !== isPaidAd ? { ...c, isPaid: isPaidAd } : c));
  }, [isPaidAd]);
  // One licence field: the context's creator licence mirrors the declaration field.
  useEffect(() => {
    setContext((c) =>
      c && c.creatorLicenseNo !== (license || null)
        ? { ...c, creatorLicenseNo: license || null }
        : c,
    );
  }, [license]);
  useEffect(() => {
    const p = target.data?.promotion;
    if (!p) return;
    setOrgId(p.org_id ?? "");
    setCampaignId(p.campaign_id ?? "");
    setTitle((v) => v || p.title);
    setCaption((v) => v || p.caption || "");
  }, [target.data]);
  const [stage, setStage] = useState<Stage | null>(null);
  const [stageDetail, setStageDetail] = useState<{ done: number; total: number } | null>(null);

  useEffect(() => {
    const p = profile.data;
    if (!p) return;
    if (p.mawthooq_license_no) setLicense((v) => v || p.mawthooq_license_no || "");
    if (p.platforms[0] && !parentId) setPlatform(p.platforms[0]);
  }, [profile.data, parentId]);
  useEffect(() => {
    const p = parent.data;
    if (!p) return;
    setKind(p.kind);
    setCaption(p.caption);
    setTitle(p.title ? `${p.title} (2)` : "");
    setPlatform(p.platform);
    setCategory(p.product_category);
    setIsPaidAd(p.is_paid_ad);
    setHasContract(p.has_written_contract);
    setAiUsed(p.ai_used);
    if (p.mawthooq_license_no) setLicense(p.mawthooq_license_no);
    if (p.kind === "text") setText(p.text_content ?? "");
  }, [parent.data]);

  // Draft recovery: only for a brand-new advertisement (never when adding a version or re-checking).
  const draftable = Boolean(user) && !promotionParam && !parentId;
  useEffect(() => {
    if (!draftable || !user) return;
    const d = loadDraft(user.id);
    if (d && (d.text || d.caption || d.title)) setRestored(d);
  }, [draftable, user]);
  useEffect(() => {
    if (!draftable || !user || restored) return;
    if (!(text || caption || title)) return;
    const h = setTimeout(
      () =>
        saveDraft(user.id, {
          step,
          kind,
          text,
          caption,
          title,
          platform,
          category,
          isPaidAd,
          hasContract,
          aiUsed,
          license,
          orgId,
          campaignId,
          context,
        }),
      600,
    );
    return () => clearTimeout(h);
  }, [
    draftable,
    user,
    restored,
    step,
    kind,
    text,
    caption,
    title,
    platform,
    category,
    isPaidAd,
    hasContract,
    aiUsed,
    license,
    orgId,
    campaignId,
    context,
  ]);
  const applyDraft = (d: Draft) => {
    setKind(d.kind as SubmissionKind);
    setText(d.text);
    setCaption(d.caption);
    setTitle(d.title);
    setPlatform(d.platform as Platform);
    setCategory(d.category as ProductCategory);
    setIsPaidAd(d.isPaidAd);
    setHasContract(d.hasContract);
    setAiUsed(d.aiUsed);
    setLicense(d.license);
    if (d.orgId) {
      setOrgPicked(true);
      setOrgId(d.orgId);
    }
    setCampaignId(d.campaignId);
    if (d.context) setContext(d.context as ContextValue);
    // Files are never stored: a restored media draft starts on the content step.
    setStep(d.kind === "text" ? clampStep(d.step) : 0);
    setRestored(null);
  };

  const effectivePlatform = context
    ? platformFromChannels(context.channels, PLATFORMS, platform)
    : platform;
  const issues = findConflicts({
    hasOrg: withContext,
    product,
    communicationType: context?.communicationType ?? null,
    category,
    channels: context?.channels ?? [],
    distribution: context?.distribution ?? null,
    isPaid: isPaidAd,
    hasContract,
    aiUsed,
    license,
  });
  const creatorFields = showsCreatorFields({
    hasOrg: withContext,
    distribution: context?.distribution ?? null,
    communicationType: context?.communicationType ?? null,
  });

  const submit = useMutation({
    mutationFn: async () => {
      if (!user) throw new ApiError("signed out", "unauthorized");
      // D207: the stored poster Blob, never the preview URL. A missing poster is optional.
      const poster =
        media?.kind === "video"
          ? (media.poster ??
            (media.previewUrl
              ? await fetch(media.previewUrl)
                  .then((r) => r.blob())
                  .catch(() => null)
              : null))
          : null;
      const versionTitle =
        title.trim() ||
        caption.trim().slice(0, 60) ||
        text.trim().slice(0, 60) ||
        media?.file.name ||
        "";
      let promotionId = promotionParam ?? null;
      let created = false;
      if (!promotionId && personalNew) {
        promotionId = await createPromotion(user.id, {
          title: versionTitle,
          sector: pSector,
          orgId: null,
          productId: null,
          channels: [platform],
          communicationType: pCommunication,
          audience: ["general"],
          isPaid: isPaidAd,
          distribution: pUse === "sponsored" ? "influencer" : "owned",
          creatorLicenseNo: license || null,
          caption,
          reviewerNotes: null,
          campaignId: null,
          deadlineAt: null,
        });
        created = true;
      } else if (!promotionId && withContext && context) {
        promotionId = await createPromotion(user.id, {
          ...context,
          isPaid: isPaidAd,
          creatorLicenseNo: license || null,
          sector: product?.sector ?? null,
          title: versionTitle,
          orgId: orgId || null,
          campaignId: campaignId || null,
          caption,
        });
        created = true;
      }
      const upload = createSubmission(
        {
          promotionId,
          userId: user.id,
          kind,
          file: kind === "text" ? null : (media?.file ?? null),
          poster,
          durationSeconds: media?.duration ? Math.round(media.duration * 10) / 10 : null,
          textContent: text,
          caption,
          title: versionTitle,
          platform: effectivePlatform,
          productCategory: category,
          isPaidAd,
          hasWrittenContract: hasContract,
          aiUsed,
          licenseNo: license,
          parentId: parentId ?? null,
          orgId: orgId || null,
          campaignId: (orgId && campaignId) || null,
        },
        (st, detail) => {
          setStage(st);
          setStageDetail(detail ?? null);
        },
        { originalInBackground: true },
      );
      if (!created || !promotionId) return upload;
      const pid = promotionId;
      return upload.catch(async (e: unknown) => {
        await deleteEmptyPromotion(pid);
        throw e;
      });
    },
    onSuccess: (id) => {
      if (user) clearDraft(user.id);
      void qc.invalidateQueries({ queryKey: ["usage"] });
      // QA3-2: the plan card (sidebar, home) reads my_subscription's usage under ["billing", …].
      void qc.invalidateQueries({ queryKey: ["billing"] });
      void navigate({ to: "/checks/$id", params: { id } });
    },
    onError: (err) => {
      setStage(null);
      toast.error(
        err instanceof ApiError && err.code === "upload"
          ? t("newCheck.errUpload")
          : dbErrorCode(err)
            ? t(`promo.errors.${dbErrorCode(err)}` as TKey)
            : ["quota_exceeded", "clip_too_long", "forbidden", "campaign_mismatch"].includes(
                  errorCode(err),
                )
              ? t(`quota.${errorCode(err)}` as TKey)
              : t("newCheck.errGeneric"),
      );
    },
  });

  const errorsOf = (s: number) =>
    stepErrors(s, {
      kind,
      hasFile: Boolean(media),
      text,
      blocking: withContext && issues.some((i) => i.level === "blocking"),
      consent,
    });
  const message = (e: FieldError) =>
    e === "file"
      ? t("newCheck.errFile")
      : e === "text"
        ? t("newCheck.errText")
        : e === "channels"
          ? t("wiz.conflict.no_channels")
          : t("newCheck.errConsent");
  const scrollTop = () => topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  const go = (to: number) => {
    if (to > step) {
      for (let s = step; s < to; s++) {
        const e = errorsOf(s);
        if (e.length) {
          setStep(s);
          setErrors(e);
          return;
        }
      }
    }
    setErrors([]);
    setStep(to);
    scrollTop();
  };
  // Item 15: never submit before the picker has settled, unless the URL fixes the target.
  const canWrite = active.ready || Boolean(orgParam) || Boolean(promotionParam);
  const start = () => {
    if (!canWrite) return;
    for (let s = 0; s < STEPS.length; s++) {
      const e = errorsOf(s);
      if (e.length) {
        setStep(s);
        setErrors(e);
        toast.error(message(e[0]!));
        return;
      }
    }
    submit.mutate();
  };
  // Fixing a field clears its error.
  useEffect(() => {
    setErrors((es) =>
      es.filter(
        (e) =>
          !(
            (e === "file" && media) ||
            (e === "text" && text.trim()) ||
            (e === "consent" && consent) ||
            (e === "channels" && !issues.some((i) => i.level === "blocking"))
          ),
      ),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [media, text, consent, context?.channels.length]);

  const busy = submit.isPending;
  const last = step === STEPS.length - 1;
  const nextLabel =
    step === 0 ? t("flow.new.nextDetails") : step === 1 ? t("flow.new.nextReview") : "";
  const primary = last ? (
    <Button
      size="lg"
      block
      loading={busy}
      disabled={!canWrite}
      onClick={start}
      icon={<ScanSearch />}
      data-testid="start-analysis"
    >
      {t("flow.new.start")}
    </Button>
  ) : (
    <Button
      size="lg"
      block
      onClick={() => go(step + 1)}
      data-testid="wizard-next"
      className="flex-row-reverse"
      icon={<ArrowLeft className="ltr:rotate-180" />}
    >
      {nextLabel}
    </Button>
  );
  const productName = product ? (lang === "en" && product.name_en) || product.name_ar : null;
  const org = orgs.data?.find((o) => o.id === orgId);
  const campaign = orgCampaigns.data?.find((c) => c.id === campaignId);
  const showStudio =
    !parentId && !addingVersion && (!orgId || ["owner", "admin", "creator"].includes(myRole ?? ""));
  const contentLine =
    kind === "text"
      ? text.trim().slice(0, 80) || "—"
      : media
        ? `${media.file.name} · ${formatBytes(media.bytes)}`
        : "—";
  const errorId = (e: FieldError) => `new-ad-error-${e}`;
  const fieldError = (e: FieldError) =>
    errors.includes(e) ? (
      <p id={errorId(e)} role="alert" className="text-sm font-medium text-red">
        {message(e)}
      </p>
    ) : null;
  const u = usage.data;
  const outOfChecks = Boolean(u && u.monthly_checks > 0 && u.used >= u.monthly_checks);

  const heading = parentId
    ? t("flow.new.titleRecheck")
    : addingVersion
      ? t("flow.new.titleVersion")
      : t("flow.new.title");

  return (
    <Page className="flex flex-col gap-6">
      <div ref={topRef} className="flex scroll-mt-24 flex-col gap-5">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-col gap-1.5">
            <p className="text-sm font-medium text-green">
              {parentId
                ? t("flow.new.eyebrowRecheck")
                : addingVersion
                  ? t("flow.new.eyebrowVersion")
                  : t("flow.new.eyebrow")}
            </p>
            <h1
              className={cn(
                "text-3xl leading-tight font-bold text-fg sm:text-4xl",
                lang === "ar" ? "font-display" : "tracking-tight",
              )}
            >
              {heading}
            </h1>
            <p className="text-fg-muted">{t("flow.new.subtitle")}</p>
          </div>
          {showStudio && (
            <Link
              to="/studio"
              data-testid="start-studio"
              className="group inline-flex items-center gap-3 self-start rounded-full border border-border bg-surface py-1.5 ps-1.5 pe-4 text-sm hover:border-ink sm:self-auto"
            >
              <span className="grid size-8 place-items-center rounded-full bg-ink text-mint">
                <Sparkles aria-hidden="true" className="size-4" />
              </span>
              <span className="flex flex-col leading-tight">
                <span className="text-xs text-fg-muted">{t("flow.new.studioQuestion")}</span>
                <span className="font-medium text-fg">{t("flow.new.studioAction")}</span>
              </span>
            </Link>
          )}
        </header>

        {target.data && (
          <Notice testId="new-version-banner" icon={<RefreshCw />}>
            {t("promo.newVersionBanner", {
              title: target.data.promotion.title,
              n: (target.data.versions.at(-1)?.version_no ?? 0) + 1,
            })}
          </Notice>
        )}
        {parent.data && (
          <Notice icon={<RefreshCw />}>
            {t("newCheck.recheckBanner", { title: parent.data.title ?? "" })}
          </Notice>
        )}
        {restored && (
          <div
            role="status"
            className="flex flex-col gap-2 rounded-md border border-border bg-surface px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between"
          >
            <span>{t("wiz.draftFound")}</span>
            <div className="flex gap-2">
              <Button size="sm" onClick={() => applyDraft(restored)}>
                {t("wiz.draftRestore")}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  if (user) clearDraft(user.id);
                  setRestored(null);
                }}
              >
                {t("wiz.draftDiscard")}
              </Button>
            </div>
          </div>
        )}

        <StepProgress step={step} onGo={go} disabled={busy} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <div className="flex min-w-0 flex-col gap-6">
          {busy ? (
            <Preparing stage={stage} detail={stageDetail} kind={kind} />
          ) : (
            <>
              {step === 0 && (
                <Panel>
                  <Section title={t("flow.new.kindQuestion")}>
                    <div
                      role="radiogroup"
                      aria-label={t("newCheck.contentType")}
                      className="grid grid-cols-2 gap-2.5 sm:grid-cols-4"
                    >
                      {KINDS.map((k) => {
                        const on = kind === k.kind;
                        return (
                          <button
                            key={k.kind}
                            type="button"
                            role="radio"
                            aria-checked={on}
                            onClick={() => {
                              if (k.kind === kind) return;
                              setKind(k.kind);
                              setMedia(null);
                              setErrors([]);
                            }}
                            className={cn(
                              "relative flex flex-col items-start gap-2 rounded-md border p-3.5 text-start transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
                              on
                                ? "border-green bg-green-bg/60 ring-1 ring-green"
                                : "border-border bg-surface hover:border-border-strong hover:bg-sunken/60",
                            )}
                          >
                            <span
                              className={cn(
                                "grid size-9 place-items-center rounded-full [&_svg]:size-[18px]",
                                on ? "bg-green text-white" : "bg-sunken text-fg-muted",
                              )}
                            >
                              {k.icon}
                            </span>
                            <span className="font-bold text-fg">{t(`kinds.${k.kind}`)}</span>
                            <span className="text-xs leading-snug text-fg-muted">
                              {t(`flow.new.kindSpec.${k.kind}` as TKey)}
                            </span>
                            {on && (
                              <Check
                                aria-hidden="true"
                                className="absolute end-3 top-3 size-4 text-green"
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </Section>

                  {kind === "text" ? (
                    <Section title={t("newCheck.textLabel")}>
                      <div className="flex flex-col gap-1.5">
                        <Textarea
                          aria-label={t("newCheck.textLabel")}
                          rows={8}
                          value={text}
                          onChange={(e) => setText(e.target.value)}
                          placeholder={t("newCheck.textPlaceholder")}
                          dir="auto"
                          aria-invalid={errors.includes("text") || undefined}
                          aria-describedby={errors.includes("text") ? errorId("text") : undefined}
                          className="min-h-48 text-base leading-relaxed"
                        />
                        <div className="flex items-center justify-between gap-2">
                          {fieldError("text") ?? <span />}
                          <span className="tabular text-xs text-fg-muted">
                            {t("flow.new.chars", { n: text.length })}
                          </span>
                        </div>
                      </div>
                    </Section>
                  ) : (
                    <Section
                      title={t(`flow.new.uploadTitle.${kind}` as TKey)}
                      aside={t("flow.new.fileKept")}
                    >
                      <UploadArea
                        kind={kind}
                        value={media}
                        onChange={(m) => {
                          setMedia(m);
                          // Frames, audio and hash are made while the form is filled in (on this device only).
                          if (m) void prepareMedia(m.file, m.kind).catch(() => {});
                        }}
                        invalid={errors.includes("file")}
                        describedBy={errors.includes("file") ? errorId("file") : undefined}
                      />
                      {fieldError("file")}
                    </Section>
                  )}

                  <Section
                    title={
                      kind === "text" ? t("flow.new.captionTitleText") : t("newCheck.captionLabel")
                    }
                    optional
                  >
                    <Textarea
                      aria-label={t("newCheck.captionLabel")}
                      rows={3}
                      value={caption}
                      onChange={(e) => setCaption(e.target.value)}
                      placeholder={t("newCheck.captionPlaceholder")}
                      dir="auto"
                    />
                    <p className="text-xs text-fg-muted">{t("newCheck.captionHint")}</p>
                  </Section>
                </Panel>
              )}

              {step === 1 && (
                <Panel testId="promotion-context">
                  {!promotionParam && (orgs.data?.length ?? 0) > 0 && (
                    <Section title={t("flow.new.workspaceTitle")}>
                      <div className="grid gap-4 sm:grid-cols-2">
                        <Field label={t("newCheck.workspace")}>
                          <Select
                            value={orgId}
                            onChange={(e) => {
                              setOrgPicked(true);
                              setOrgId(e.target.value);
                              setCampaignId("");
                              setContext(null);
                            }}
                          >
                            <option value="">{t("newCheck.personal")}</option>
                            {orgs.data!.map((o) => (
                              <option key={o.id} value={o.id}>
                                {o.name}
                              </option>
                            ))}
                          </Select>
                        </Field>
                        {orgId && (
                          <Field label={t("newCheck.campaign")}>
                            <Select
                              value={campaignId}
                              onChange={(e) => setCampaignId(e.target.value)}
                            >
                              <option value="">{t("newCheck.none")}</option>
                              {(orgCampaigns.data ?? []).map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name}
                                </option>
                              ))}
                            </Select>
                          </Field>
                        )}
                      </div>
                    </Section>
                  )}

                  {personalNew ? (
                    <div className="flex flex-col gap-7" data-testid="personal-context">
                      <Section title={t("flow.new.useTitle")}>
                        <div
                          role="radiogroup"
                          aria-label={t("personalCheck.use")}
                          className="grid gap-2.5 sm:grid-cols-3"
                          data-testid="personal-use"
                        >
                          {(["own", "sponsored", "personal"] as const).map((x) => (
                            <ChoiceCard
                              key={x}
                              checked={pUse === x}
                              onSelect={() => setPUse(x)}
                              title={t(`personalCheck.useOption.${x}` as TKey)}
                              body={t(`personalCheck.useHint.${x}` as TKey)}
                            />
                          ))}
                        </div>
                      </Section>
                      <Section title={t("flow.new.whereTitle")}>
                        <div
                          role="radiogroup"
                          aria-label={t("newCheck.platform")}
                          className="flex flex-wrap gap-2"
                        >
                          {PLATFORMS.map((p) => (
                            <Chip key={p} checked={platform === p} onSelect={() => setPlatform(p)}>
                              {t(`platforms.${p}`)}
                            </Chip>
                          ))}
                        </div>
                      </Section>
                      <Section
                        title={t("personalCheck.sector")}
                        hint={t("personalCheck.sectorHint")}
                      >
                        <Select
                          aria-label={t("personalCheck.sector")}
                          value={pSector}
                          onChange={(e) => setPSector(e.target.value)}
                          data-testid="personal-sector"
                          className="sm:max-w-sm"
                        >
                          {PERSONAL_SECTORS.map((x) => (
                            <option key={x} value={x}>
                              {t(`ws.sector.${x}` as TKey)}
                            </option>
                          ))}
                        </Select>
                        <p
                          className="flex items-start gap-2 rounded-md bg-sunken px-3 py-2.5 text-xs leading-relaxed text-fg-muted"
                          data-testid="automatic-authorities"
                        >
                          <Info aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
                          {t("flow.new.automatic")}
                        </p>
                      </Section>
                    </div>
                  ) : context ? (
                    <Section title={t("flow.new.contextTitle")}>
                      <ContextFields
                        value={context}
                        onChange={(v) => {
                          if (v.communicationType !== context.communicationType)
                            setCommTouched(true);
                          setContext(v);
                        }}
                        products={products.data ?? []}
                        omit={["isPaid", "creatorLicenseNo"]}
                      />
                      {fieldError("channels")}
                    </Section>
                  ) : (
                    <Section title={t("flow.new.whereTitle")}>
                      <div
                        role="radiogroup"
                        aria-label={t("newCheck.platform")}
                        className="flex flex-wrap gap-2"
                      >
                        {PLATFORMS.map((p) => (
                          <Chip key={p} checked={platform === p} onSelect={() => setPlatform(p)}>
                            {t(`platforms.${p}`)}
                          </Chip>
                        ))}
                      </div>
                      <p className="text-xs text-fg-muted">
                        {addingVersion ? t("wiz.versionContextNote") : t("wiz.personalContextNote")}
                      </p>
                    </Section>
                  )}

                  <Section title={t("flow.new.declTitle")}>
                    <div className="divide-y divide-border rounded-md border border-border px-4">
                      <Switch
                        checked={isPaidAd}
                        onCheckedChange={setIsPaidAd}
                        label={t("newCheck.paidAd")}
                        hint={t("newCheck.paidAdHint")}
                      />
                      <Switch
                        checked={aiUsed}
                        onCheckedChange={setAiUsed}
                        label={t("newCheck.aiUsed")}
                        hint={t("newCheck.aiUsedHint")}
                      />
                      {creatorFields && isPaidAd && (
                        <Switch
                          checked={hasContract}
                          onCheckedChange={setHasContract}
                          label={t("newCheck.contract")}
                          hint={t("newCheck.contractHint")}
                        />
                      )}
                    </div>
                    {creatorFields && (
                      <Field
                        label={t("newCheck.license")}
                        hint={t("wiz.licenseHint")}
                        optional
                        optionalLabel={t("common.optional")}
                      >
                        <Input
                          value={license}
                          onChange={(e) => setLicense(e.target.value)}
                          placeholder="MW-0000-00000"
                          dir="ltr"
                          className="text-start rtl:text-end sm:max-w-xs"
                        />
                      </Field>
                    )}
                  </Section>

                  <Section title={t("flow.new.nameTitle")} optional>
                    <Input
                      aria-label={t("newCheck.titleLabel")}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder={t("newCheck.titlePlaceholder")}
                      maxLength={120}
                      dir="auto"
                    />
                    <p className="text-xs text-fg-muted">{t("newCheck.titleHint")}</p>
                  </Section>

                  {!personalNew && (
                    <div className="border-t border-border pt-4">
                      <button
                        type="button"
                        aria-expanded={moreOpen}
                        onClick={() => setMoreOpen((x) => !x)}
                        className="text-sm font-medium text-green underline-offset-4 hover:underline"
                      >
                        {moreOpen ? t("flow.new.lessOptions") : t("flow.new.moreOptions")}
                      </button>
                      {moreOpen && (
                        <div className="mt-4 sm:max-w-sm">
                          <Field
                            label={t("newCheck.category")}
                            hint={product ? t("wiz.categoryFromProduct") : undefined}
                          >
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
                      )}
                    </div>
                  )}

                  {issues.length > 0 && <Conflicts issues={issues} />}
                </Panel>
              )}

              {step === 2 && (
                <div className="flex flex-col gap-5">
                  <Panel testId="review-summary">
                    <div className="flex flex-col gap-4 sm:flex-row">
                      <AdThumb kind={kind} media={media} text={text} className="sm:w-40" />
                      <div className="flex min-w-0 flex-1 flex-col gap-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-fg-muted">
                              {t(`kinds.${kind}`)}
                            </p>
                            <p className="truncate text-lg font-bold text-fg" dir="auto">
                              {title ||
                                caption.slice(0, 60) ||
                                text.slice(0, 60) ||
                                media?.file.name ||
                                "—"}
                            </p>
                          </div>
                          <EditLink onClick={() => go(0)} />
                        </div>
                        <p className="truncate text-sm text-fg-muted" dir="auto">
                          {contentLine}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-start justify-between gap-3 border-t border-border pt-4">
                      <dl className="grid flex-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                        <Row label={t("newCheck.workspace")}>
                          {org?.name ?? t("newCheck.personal")}
                        </Row>
                        {!personalNew && campaign && (
                          <Row label={t("newCheck.campaign")}>{campaign.name}</Row>
                        )}
                        {!personalNew && withContext && (
                          <Row label={t("promo.product")}>
                            {productName ?? t("promo.noProduct")}
                          </Row>
                        )}
                        {personalNew && (
                          <Row label={t("personalCheck.use")}>
                            {t(`personalCheck.useOption.${pUse}` as TKey)}
                          </Row>
                        )}
                        <Row label={t("ws.info.sector")}>
                          {t(
                            `ws.sector.${personalNew ? pSector : (product?.sector ?? orgSector ?? "other")}` as TKey,
                          )}
                        </Row>
                        <Row label={t("promo.channels")}>
                          {context?.channels.length
                            ? context.channels
                                .map((c) => t(`promo.channel.${c}` as TKey))
                                .join("، ")
                            : t(`platforms.${effectivePlatform}`)}
                        </Row>
                        <Row label={t("promo.communicationType")}>
                          {context
                            ? t(`promo.commType.${context.communicationType}` as TKey)
                            : personalNew
                              ? t(`promo.commType.${pCommunication}` as TKey)
                              : "—"}
                        </Row>
                        <Row label={t("flow.new.declTitle")}>
                          {[
                            isPaidAd ? t("flow.new.paid") : t("flow.new.notPaid"),
                            aiUsed ? t("flow.new.aiUsed") : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </Row>
                        {personalNew && (
                          <Row label={t("authority.title")}>
                            {t("personalCheck.allAuthorities")}
                          </Row>
                        )}
                      </dl>
                      <EditLink onClick={() => go(1)} />
                    </div>
                  </Panel>

                  {issues.length > 0 && <Conflicts issues={issues} onFix={() => go(1)} />}

                  <Panel>
                    <Section title={t("flow.new.whatNext")}>
                      <ol className="grid gap-3 sm:grid-cols-3">
                        {(["next1", "next2", "next3"] as const).map((k, i) => (
                          <li key={k} className="flex items-start gap-3 text-sm sm:flex-col">
                            <span className="tabular grid size-7 shrink-0 place-items-center rounded-full bg-green-bg text-xs font-bold text-green">
                              {i + 1}
                            </span>
                            <span className="text-fg">{t(`flow.new.${k}`)}</span>
                          </li>
                        ))}
                      </ol>
                    </Section>
                    {u && u.monthly_checks > 0 && (
                      <p
                        data-testid="usage-note"
                        className={cn(
                          "flex flex-wrap items-center gap-x-2 rounded-md px-3 py-2 text-sm",
                          outOfChecks ? "bg-amber-bg text-amber-text" : "bg-sunken text-fg-muted",
                        )}
                      >
                        {outOfChecks
                          ? t("flow.new.usageOut", { used: u.used, limit: u.monthly_checks })
                          : t("flow.new.usage", { used: u.used, limit: u.monthly_checks })}
                        {outOfChecks && (
                          <Link to="/billing" className="font-medium underline underline-offset-4">
                            {t("flow.new.plans")}
                          </Link>
                        )}
                      </p>
                    )}
                    <div className="flex flex-col gap-2 border-t border-border pt-4">
                      <Checkbox
                        checked={consent}
                        onChange={(e) => setConsent(e.target.checked)}
                        label={t("newCheck.consent")}
                        aria-invalid={errors.includes("consent") || undefined}
                        aria-describedby={
                          errors.includes("consent") ? errorId("consent") : undefined
                        }
                      />
                      {fieldError("consent")}
                    </div>
                  </Panel>
                </div>
              )}
            </>
          )}

          {!busy && (
            <div className="hidden items-center justify-between gap-3 md:flex">
              <Button
                variant="ghost"
                disabled={step === 0}
                icon={<ArrowRight className="ltr:rotate-180" />}
                onClick={() => go(step - 1)}
                className={cn(step === 0 && "invisible")}
              >
                {t("common.back")}
              </Button>
              <div className="w-80">{primary}</div>
            </div>
          )}
        </div>

        <aside className="hidden flex-col gap-4 lg:sticky lg:top-24 lg:flex">
          <section className="overflow-hidden rounded-lg border border-border bg-surface">
            <AdThumb kind={kind} media={media} text={text} className="rounded-none" tall />
            <div className="flex flex-col gap-1 p-4">
              <p className="text-xs text-fg-muted">{t("flow.new.side.title")}</p>
              <p className="truncate font-bold text-fg" dir="auto">
                {title ||
                  caption.slice(0, 50) ||
                  text.slice(0, 50) ||
                  media?.file.name ||
                  t("flow.new.side.empty")}
              </p>
            </div>
          </section>
          <section className="rounded-lg bg-ink p-5 text-paper">
            <h2 className="text-base font-bold text-paper">{t("newCheck.sideTitle")}</h2>
            <ul className="mt-3 flex flex-col gap-2.5 text-sm text-paper/90">
              {CHECKS[kind].map((k) => (
                <li key={k} className="flex items-start gap-2.5">
                  <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-mint" />
                  {t(k)}
                </li>
              ))}
            </ul>
            <p className="mt-4 flex items-start gap-2 border-t border-paper/15 pt-4 text-xs leading-relaxed text-paper/75">
              <Lock aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-mint" />
              {t("newCheck.privacyBody")}
            </p>
          </section>
          {addingVersion && target.data && (
            <Link
              to="/promotions/$id"
              params={{ id: target.data.promotion.id }}
              className="text-sm text-green underline-offset-4 hover:underline"
            >
              {t("wiz.backToAd")}
            </Link>
          )}
        </aside>
      </div>

      <MobileActionBar>
        {!busy && (
          <div className="flex gap-2">
            {step > 0 && (
              <Button variant="secondary" size="lg" onClick={() => go(step - 1)}>
                {t("common.back")}
              </Button>
            )}
            <div className="flex-1">{primary}</div>
          </div>
        )}
      </MobileActionBar>
    </Page>
  );
}

function StepProgress({
  step,
  onGo,
  disabled,
}: {
  step: number;
  onGo: (n: number) => void;
  disabled: boolean;
}) {
  const { t } = useI18n();
  return (
    <nav aria-label={t("wiz.stepsLabel")}>
      <ol className="flex items-center gap-2 sm:gap-3" data-testid="wizard-steps">
        {STEPS.map((s, i) => {
          const done = i < step;
          const current = i === step;
          return (
            <li key={s} className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
              <button
                type="button"
                disabled={disabled}
                onClick={() => onGo(i)}
                aria-current={current ? "step" : undefined}
                className="flex min-w-0 items-center gap-2 rounded-full text-start focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              >
                <span
                  className={cn(
                    "tabular grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold transition-colors",
                    current && "bg-ink text-paper",
                    done && "bg-green text-white",
                    !current && !done && "border border-border-strong text-fg-muted",
                  )}
                >
                  {done ? <Check aria-hidden="true" className="size-4" /> : i + 1}
                </span>
                <span
                  className={cn(
                    "truncate text-sm",
                    current ? "font-bold text-fg" : "text-fg-muted",
                    !current && "hidden sm:inline",
                  )}
                >
                  <span className="sr-only">
                    {t("wiz.stepOf", { n: i + 1, total: STEPS.length })} ·{" "}
                  </span>
                  {t(`flow.new.step.${s}` as TKey)}
                </span>
              </button>
              {i < STEPS.length - 1 && (
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-0.5 min-w-4 flex-1 rounded-full",
                    i < step ? "bg-green" : "bg-border",
                  )}
                />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function Panel({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <section
      data-testid={testId}
      className="flex flex-col gap-7 rounded-lg border border-border bg-surface p-5 sm:p-7"
    >
      {children}
    </section>
  );
}

function Section({
  title,
  hint,
  aside,
  optional,
  children,
}: {
  title: string;
  hint?: string;
  aside?: string;
  optional?: boolean;
  children: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <h2 className="text-base font-bold text-fg">
          {title}
          {optional && (
            <span className="ms-2 text-xs font-normal text-fg-muted">{t("common.optional")}</span>
          )}
        </h2>
        {aside && <span className="text-xs text-fg-muted">{aside}</span>}
      </div>
      {hint && <p className="-mt-2 text-xs text-fg-muted">{hint}</p>}
      {children}
    </div>
  );
}

function Notice({
  children,
  icon,
  testId,
}: {
  children: ReactNode;
  icon: ReactNode;
  testId?: string;
}) {
  return (
    <p
      data-testid={testId}
      className="flex items-start gap-3 rounded-md border border-green/20 bg-green-bg px-4 py-3 text-sm text-fg [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-green"
    >
      {icon}
      <span>{children}</span>
    </p>
  );
}

function ChoiceCard({
  checked,
  onSelect,
  title,
  body,
}: {
  checked: boolean;
  onSelect: () => void;
  title: string;
  body: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      onClick={onSelect}
      className={cn(
        "flex flex-col items-start gap-1 rounded-md border p-3.5 text-start transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
        checked
          ? "border-green bg-green-bg/60 ring-1 ring-green"
          : "border-border bg-surface hover:border-border-strong",
      )}
    >
      <span className="flex w-full items-start justify-between gap-2 text-sm font-bold text-fg">
        {title}
        <span
          aria-hidden="true"
          className={cn(
            "mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border",
            checked ? "border-green bg-green" : "border-border-strong",
          )}
        >
          {checked && <span className="size-1.5 rounded-full bg-white" />}
        </span>
      </span>
      <span className="text-xs leading-relaxed text-fg-muted">{body}</span>
    </button>
  );
}

function Chip({
  checked,
  onSelect,
  children,
}: {
  checked: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      onClick={onSelect}
      className={cn(
        "inline-flex min-h-10 items-center gap-1.5 rounded-full border px-4 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
        checked
          ? "border-ink bg-ink text-paper"
          : "border-border bg-surface text-fg hover:border-border-strong",
      )}
    >
      {checked && <Check aria-hidden="true" className="size-3.5" />}
      {children}
    </button>
  );
}

function Conflicts({
  issues,
  onFix,
}: {
  issues: { key: string; level: "warning" | "info" | "blocking" }[];
  onFix?: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-2" data-testid="wizard-conflicts">
      <h2 className="text-sm font-bold text-fg">{t("flow.new.notesTitle")}</h2>
      <ul className="flex flex-col gap-1.5">
        {issues.map((c) => (
          <li
            key={c.key}
            className={cn(
              "flex items-start gap-2 rounded-md px-3 py-2 text-sm",
              c.level === "info" ? "bg-sunken text-fg" : "bg-amber-bg text-fg",
            )}
          >
            {c.level === "info" ? (
              <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-fg-muted" />
            ) : (
              <AlertTriangle
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-amber-text"
              />
            )}
            <span>
              <span className="sr-only">{t(`wiz.level.${c.level}` as TKey)}: </span>
              {t(`wiz.conflict.${c.key}` as TKey)}
            </span>
          </li>
        ))}
      </ul>
      {onFix && (
        <Button size="sm" variant="secondary" className="self-start" onClick={onFix}>
          {t("wiz.fixContext")}
        </Button>
      )}
    </div>
  );
}

function AdThumb({
  kind,
  media,
  text,
  className,
  tall,
}: {
  kind: SubmissionKind;
  media: InspectedMedia | null;
  text: string;
  className?: string;
  tall?: boolean;
}) {
  const { t } = useI18n();
  const base = cn(
    "relative grid shrink-0 place-items-center overflow-hidden rounded-md",
    tall ? "h-48" : "h-32",
    className,
  );
  if (kind === "text")
    return (
      <div className={cn(base, "place-items-stretch bg-sunken p-4")}>
        <p dir="auto" className="line-clamp-6 text-sm leading-relaxed text-fg">
          {text || <span className="text-fg-muted">{t("flow.new.side.empty")}</span>}
        </p>
      </div>
    );
  if (media?.previewUrl)
    return (
      <div className={cn(base, "bg-ink")}>
        <img src={media.previewUrl} alt="" className="size-full object-cover" />
      </div>
    );
  const Icon = kind === "video" ? FileVideo : kind === "pdf" ? FileType2 : FileImage;
  return (
    <div className={cn(base, media ? "bg-green-bg text-green" : "bg-sunken text-fg-muted")}>
      <span className="flex flex-col items-center gap-2 text-xs">
        <Icon aria-hidden="true" className="size-8" />
        {!media && t("flow.new.side.empty")}
      </span>
    </div>
  );
}

function EditLink({ onClick }: { onClick: () => void }) {
  const { t } = useI18n();
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-xs font-medium text-green hover:bg-green-bg"
    >
      <Pencil aria-hidden="true" className="size-3.5" />
      {t("flow.new.edit")}
    </button>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col">
      <dt className="text-xs text-fg-muted">{label}</dt>
      <dd className="font-medium break-words text-fg" dir="auto">
        {children}
      </dd>
    </div>
  );
}

/** In-place progress while the browser prepares and uploads the ad (before the analysis page takes over). */
function Preparing({
  stage,
  detail,
  kind,
}: {
  stage: Stage | null;
  detail: { done: number; total: number } | null;
  kind: SubmissionKind;
}) {
  const { t } = useI18n();
  const stages = kind === "text" ? (["hashing", "saving"] as Stage[]) : STAGES;
  const at = stage ? stages.indexOf(stage) : 0;
  return (
    <section
      className="flex flex-col items-center gap-6 rounded-lg border border-border bg-surface px-5 py-10 text-center sm:px-10"
      data-testid="preparing"
      aria-live="polite"
    >
      <span className="grid size-16 place-items-center rounded-full bg-green-bg text-green">
        <Spinner className="size-7" />
      </span>
      <div className="flex flex-col gap-1">
        <h2 className="text-2xl font-bold">{t("flow.new.preparingTitle")}</h2>
        <p className="text-fg-muted">{t("flow.new.preparingBody")}</p>
      </div>
      <ol className="flex w-full max-w-md flex-col gap-1 text-start">
        {stages.map((s, i) => {
          const done = i < at;
          const current = i === at;
          return (
            <li
              key={s}
              className={cn(
                "flex items-center gap-3 rounded-md px-3 py-2 text-sm",
                current && "bg-green-bg/60",
              )}
            >
              <span
                className={cn(
                  "grid size-6 shrink-0 place-items-center rounded-full",
                  done && "bg-green text-white",
                  current && "text-green",
                  !done && !current && "border border-border",
                )}
              >
                {done ? (
                  <Check aria-hidden="true" className="size-3.5" />
                ) : current ? (
                  <Spinner className="size-3.5" />
                ) : null}
              </span>
              <span className={cn("flex-1", done || current ? "text-fg" : "text-fg-muted")}>
                {t(`newCheck.stage${s[0]!.toUpperCase()}${s.slice(1)}` as TKey)}
              </span>
              {current && s === "extracting" && detail && detail.total > 0 && (
                <span className="tabular text-xs font-medium text-green">
                  {Math.round((detail.done / detail.total) * 100)}٪
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
