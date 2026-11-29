import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { ChevronDown, Download, KeyRound, Trash2 } from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  Button,
  Dialog,
  ErrorState,
  Field,
  Input,
  Page,
  SegmentedControl,
  Skeleton,
  Switch,
  toast,
} from "@/components/ui";
import { useI18n, type Lang } from "@/i18n";
import { signOut, updatePassword, useAuth } from "@/lib/api/auth";
import { PLATFORMS, updateProfile, type Platform } from "@/lib/api/data";
import {
  deleteAccount,
  downloadFile,
  errorCode,
  exportMyData,
  updateNotifyPrefs,
} from "@/lib/api/features";
import { useProfile } from "@/lib/api/hooks";
import { savePersonalPreferences, type PersonalWorkspace } from "@/lib/api/personal";
import { cn } from "@/lib/utils";
import { PlanSummary } from "./creator";

/** One settings section: what it is (start side) and its controls (end side) on desktop; stacked on mobile. */
function Section({
  id,
  title,
  body,
  children,
}: {
  id: string;
  title: string;
  body?: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={`${id}-title`}
      className="grid gap-4 border-b border-border py-7 first:pt-2 last:border-0 md:grid-cols-[220px_minmax(0,1fr)] md:gap-10"
    >
      <div className="flex flex-col gap-1">
        <h2 id={`${id}-title`} className="font-bold text-ink">
          {title}
        </h2>
        {body && <p className="text-sm leading-relaxed text-fg-muted">{body}</p>}
      </div>
      <div className="flex min-w-0 flex-col gap-4">{children}</div>
    </section>
  );
}

/**
 * Creator settings (CREATOR redesign, D249): one calm page with four sections — you (one name, Mawthooq licence,
 * platforms), your plan (the same summary as the home, linking to /billing), preferences, and your account
 * (password, data export, and a folded delete). Nothing organisational, and no regulatory authority is chosen by
 * the user (D213: all are considered automatically). Saving the name updates both the profile and the personal
 * workspace, so the creator never sees two «name» fields.
 */
export function PersonalSettingsPage({ workspace }: { workspace: PersonalWorkspace }) {
  const { t, lang, setLang } = useI18n();
  const { user } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const profile = useProfile(user?.id);
  const [name, setName] = useState("");
  const [license, setLicense] = useState("");
  const [platforms, setPlatforms] = useState<Platform[]>([]);
  const [password, setPassword] = useState("");
  const [pwError, setPwError] = useState<string>();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState("");

  useEffect(() => {
    if (!profile.data) return;
    setName(profile.data.display_name ?? workspace.display_name ?? "");
    setLicense(profile.data.mawthooq_license_no ?? "");
    setPlatforms(profile.data.platforms);
  }, [profile.data, workspace.display_name]);

  const save = useMutation({
    mutationFn: async () => {
      const n = name.trim();
      await updateProfile(user!.id, {
        display_name: n || null,
        mawthooq_license_no: license.trim() || null,
        platforms,
      });
      // D213: authorities are always considered automatically; only the display name is a preference.
      await savePersonalPreferences(n, []);
    },
    onSuccess: () => {
      toast.success(t("settings.saved"));
      void qc.invalidateQueries({ queryKey: ["profile", user?.id] });
      void qc.invalidateQueries({ queryKey: ["personal-workspace"] });
    },
    onError: () => toast.error(t("errors.generic")),
  });
  const notify = useMutation({
    mutationFn: (v: boolean) => updateNotifyPrefs(user!.id, { notify_email: v }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["profile", user?.id] }),
    onError: () => toast.error(t("errors.generic")),
  });
  const changePw = useMutation({
    mutationFn: () => updatePassword(password),
    onSuccess: () => {
      setPassword("");
      toast.success(t("auth.passwordUpdated"));
    },
    onError: () => toast.error(t("auth.errors.weakPassword")),
  });
  const exporter = useMutation({
    mutationFn: async () => {
      const data = await exportMyData(user!.id);
      downloadFile(
        `saleem-export-${new Date().toISOString().slice(0, 10)}.json`,
        JSON.stringify(data, null, 2),
        "application/json",
      );
    },
    onSuccess: () => toast.success(t("settings.exportDone")),
    onError: () => toast.error(t("errors.generic")),
  });
  const remover = useMutation({
    mutationFn: () => deleteAccount(confirmEmail),
    onSuccess: async () => {
      await signOut();
      qc.clear();
      toast.success(t("settings.deleteDone"));
      void navigate({ to: "/" });
    },
    onError: (e) => {
      const code = errorCode(e);
      toast.error(
        code === "confirmation_mismatch" ? t("settings.deleteMismatch") : t("errors.generic"),
      );
    },
  });
  const onSave = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };
  const display = lang === "ar" ? "font-display" : "tracking-tight";

  return (
    <Page narrow className="flex flex-col gap-4">
      <header className="flex flex-col gap-1.5" data-testid="personal-settings">
        <h1 className={cn("text-3xl font-bold text-ink", display)}>{t("settings.title")}</h1>
        <p className="text-fg-muted">{t("me.settings.body")}</p>
      </header>
      {profile.isError ? (
        <ErrorState
          title={t("settings.loadError")}
          retryLabel={t("common.retry")}
          onRetry={() => void profile.refetch()}
        />
      ) : profile.isPending ? (
        <Skeleton className="h-96 rounded-[20px]" />
      ) : (
        <div className="rounded-[24px] border border-border bg-surface px-5 sm:px-8">
          <Section id="me-profile" title={t("me.settings.you")} body={t("me.settings.youBody")}>
            <form onSubmit={onSave} className="flex flex-col gap-4">
              <Field label={t("settings.displayName")} hint={t("me.settings.nameHint")}>
                <Input
                  value={name}
                  maxLength={80}
                  onChange={(e) => setName(e.target.value)}
                  dir="auto"
                  data-testid="personal-settings-name"
                />
              </Field>
              <Field label={t("settings.email")}>
                <Input
                  value={user?.email ?? ""}
                  readOnly
                  disabled
                  dir="ltr"
                  className="rtl:text-end"
                />
              </Field>
              <Field
                label={t("settings.license")}
                hint={t("settings.licenseHint")}
                optional
                optionalLabel={t("common.optional")}
              >
                <Input
                  value={license}
                  onChange={(e) => setLicense(e.target.value)}
                  dir="ltr"
                  placeholder="MW-0000-00000"
                  className="rtl:text-end"
                />
              </Field>
              <fieldset className="flex flex-col gap-2">
                <legend className="text-sm font-medium">{t("settings.platforms")}</legend>
                <p className="text-xs text-fg-muted">{t("settings.platformsHint")}</p>
                <div className="mt-1 flex flex-wrap gap-2">
                  {PLATFORMS.map((p) => {
                    const on = platforms.includes(p);
                    return (
                      <button
                        key={p}
                        type="button"
                        aria-pressed={on}
                        onClick={() =>
                          setPlatforms((xs) => (on ? xs.filter((x) => x !== p) : [...xs, p]))
                        }
                        className={cn(
                          "inline-flex h-10 items-center rounded-full border px-4 text-sm font-medium transition-colors",
                          on
                            ? "border-green bg-green-bg text-ready"
                            : "border-border-strong bg-surface text-fg hover:bg-sunken",
                        )}
                      >
                        {t(`platforms.${p}`)}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
              <Button
                type="submit"
                loading={save.isPending}
                className="self-start"
                data-testid="personal-settings-save"
              >
                {t("settings.save")}
              </Button>
            </form>
          </Section>

          <Section id="me-plan" title={t("me.plan.title")} body={t("me.settings.planBody")}>
            <PlanSummary demo={workspace.is_demo} className="bg-paper/40" />
          </Section>

          <Section id="me-prefs" title={t("settings.preferences")}>
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium">{t("settings.language")}</span>
              <SegmentedControl
                label={t("settings.language")}
                className="self-start"
                value={lang}
                onValueChange={(l: Lang) => {
                  setLang(l);
                  if (user) void updateNotifyPrefs(user.id, { preferred_lang: l });
                }}
                options={[
                  { value: "ar", label: "العربية" },
                  { value: "en", label: "English" },
                ]}
              />
            </div>
            <Switch
              checked={profile.data?.notify_email ?? true}
              onCheckedChange={(v) => notify.mutate(v)}
              label={t("settings.notifyEmail")}
              hint={t("settings.notifyEmailHint")}
              className="border-t border-border"
            />
          </Section>

          <Section
            id="me-account"
            title={t("me.settings.account")}
            body={t("me.settings.accountBody")}
          >
            <form
              className="flex flex-col gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (password.length < 8) return setPwError(t("auth.errPassword"));
                setPwError(undefined);
                changePw.mutate();
              }}
            >
              <Field label={t("auth.newPassword")} hint={t("auth.passwordHint")} error={pwError}>
                <Input
                  type="password"
                  autoComplete="new-password"
                  dir="ltr"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="rtl:text-end"
                />
              </Field>
              <Button
                type="submit"
                variant="secondary"
                icon={<KeyRound />}
                className="self-start"
                loading={changePw.isPending}
              >
                {t("auth.updatePassword")}
              </Button>
            </form>
            <div className="flex flex-col gap-2 border-t border-border pt-4">
              <p className="text-sm text-fg-muted">{t("settings.exportBody")}</p>
              <Button
                variant="secondary"
                icon={<Download />}
                loading={exporter.isPending}
                onClick={() => exporter.mutate()}
                className="self-start"
              >
                {t("settings.export")}
              </Button>
            </div>
            <details className="group border-t border-border pt-4">
              <summary className="flex cursor-pointer list-none items-center gap-1.5 text-sm font-medium text-red [&::-webkit-details-marker]:hidden">
                <ChevronDown
                  aria-hidden="true"
                  className="size-4 transition-transform group-open:rotate-180"
                />
                {t("settings.deleteTitle")}
              </summary>
              <div className="mt-3 flex flex-col gap-2">
                <p className="text-sm text-fg-muted">{t("settings.deleteBody")}</p>
                <Button
                  variant="danger"
                  icon={<Trash2 />}
                  onClick={() => setConfirmOpen(true)}
                  className="self-start"
                >
                  {t("settings.delete")}
                </Button>
              </div>
            </details>
          </Section>
        </div>
      )}

      <Dialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t("settings.deleteConfirmTitle")}
        description={t("settings.deleteConfirmBody")}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="danger"
              loading={remover.isPending}
              disabled={confirmEmail.trim().toLowerCase() !== (user?.email ?? "").toLowerCase()}
              onClick={() => remover.mutate()}
            >
              {t("settings.deleteConfirm")}
            </Button>
          </>
        }
      >
        <Field label={t("settings.deleteTypeEmail", { email: user?.email ?? "" })}>
          <Input
            value={confirmEmail}
            onChange={(e) => setConfirmEmail(e.target.value)}
            dir="ltr"
            autoComplete="off"
            className="rtl:text-end"
          />
        </Field>
      </Dialog>
    </Page>
  );
}
