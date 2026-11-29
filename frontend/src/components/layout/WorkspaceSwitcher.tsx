import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Building2, Check, ChevronDown, FlaskConical, UserRound } from "lucide-react";
import { useState } from "react";
import { Spinner, toast } from "@/components/ui";
import { useI18n, type TKey } from "@/i18n";
import {
  DEMO_LOGINS,
  DEMO_PERSONAS,
  INDIVIDUAL_DEMO,
  signInAsPersona,
  useAuth,
  type DemoPersona,
} from "@/lib/api/auth";
import { PERSONAL, type OrgPicker } from "@/features/libraries/orgPicker";
import { cn } from "@/lib/utils";

const itemClass =
  "flex h-10 cursor-pointer items-center gap-2.5 rounded-sm px-3 text-sm outline-none data-[disabled]:opacity-50 data-[highlighted]:bg-sunken [&_svg]:size-4 [&_svg]:shrink-0";

/** Query caches that survive a workspace switch (the workspace list itself). */
const KEEP = ["orgs", "my-memberships", "personal-workspace", "is-admin"];

/**
 * The active workspace, always visible in the header (FE redesign: it used to be inside the account menu). It shows
 * where you are and your role there, and switches workspace in one step. For a demo session it also offers the other
 * demo roles: one click signs in as that persona through the same demo-login broker as the login page (no password
 * in the browser, DEMO_MODE unchanged) and opens its home.
 */
export function WorkspaceSwitcher({ picker }: { picker: OrgPicker }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  if (!user) return null;
  const orgs = picker.orgs.data ?? [];
  const personal = picker.personal.data;
  const demo = DEMO_LOGINS && user.app_metadata?.["demo"] === true;
  const active = orgs.find((o) => o.id === picker.orgId);
  const isPersonal = picker.mode === "personal";
  const name = isPersonal ? t("work.shell.personal") : (active?.name ?? t("work.home.eyebrow"));
  const role = !isPersonal && picker.role ? t(`org.roles.${picker.role}` as TKey) : null;
  const choices = orgs.length + (personal ? 1 : 0);
  if (picker.orgs.isPending || picker.personal.isPending) return null;
  if (choices <= 1 && !demo)
    return (
      <span
        className="hidden min-w-0 items-center gap-2 rounded-full border border-border px-3 py-1.5 text-sm sm:inline-flex"
        data-testid="workspace-pill"
      >
        {isPersonal ? (
          <UserRound aria-hidden="true" className="size-4 text-fg-muted" />
        ) : (
          <Building2 aria-hidden="true" className="size-4 text-fg-muted" />
        )}
        <span className="max-w-48 truncate font-medium">{name}</span>
        {role && <span className="hidden text-fg-muted lg:inline">· {role}</span>}
      </span>
    );

  const switchTo = (id: string) => {
    if (id === (isPersonal ? PERSONAL : picker.orgId)) return;
    picker.setOrgId(id);
    // D211: data loaded in one workspace is never shown in another (the server still scopes every read).
    qc.removeQueries({ predicate: (q) => !KEEP.includes(String(q.queryKey[0])) });
    void navigate({ to: "/dashboard" });
  };
  const switchDemo = async (p: DemoPersona | typeof INDIVIDUAL_DEMO) => {
    setBusy(p);
    try {
      await signInAsPersona(p);
      picker.setOrgId(p === INDIVIDUAL_DEMO ? PERSONAL : "");
      qc.clear();
      void navigate({ to: "/dashboard" });
    } catch {
      toast.error(t("work.shell.demoError"));
    } finally {
      setBusy(null);
    }
  };
  const currentDemo: string | null = isPersonal ? INDIVIDUAL_DEMO : picker.role;

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        data-testid="workspace-switcher"
        aria-label={`${t("work.shell.workspace")}: ${name}${role ? ` · ${role}` : ""}`}
        className="inline-flex size-10 shrink-0 items-center justify-center gap-2 rounded-full border border-border bg-surface sm:w-auto sm:min-w-0 sm:shrink sm:justify-start sm:px-3 text-sm outline-none hover:bg-sunken focus-visible:ring-2 focus-visible:ring-green"
      >
        {busy ? (
          <Spinner className="size-4" />
        ) : isPersonal ? (
          <UserRound aria-hidden="true" className="size-4 shrink-0 text-fg-muted" />
        ) : (
          <Building2 aria-hidden="true" className="size-4 shrink-0 text-fg-muted" />
        )}
        <span className="hidden max-w-48 truncate font-medium sm:inline">{name}</span>
        {role && <span className="hidden truncate text-fg-muted lg:inline">· {role}</span>}
        <ChevronDown
          aria-hidden="true"
          className="hidden size-3.5 shrink-0 text-fg-muted sm:block"
        />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          sideOffset={6}
          data-testid="workspace-menu"
          className="z-50 max-h-[80vh] min-w-64 overflow-y-auto rounded-md border border-border bg-surface p-1.5 shadow-overlay animate-[fade-in_150ms_ease-out]"
        >
          {choices > 1 && (
            <>
              <DropdownMenu.Label className="px-3 py-1 text-xs text-fg-muted">
                {t("work.shell.switchTo")}
              </DropdownMenu.Label>
              {personal && (
                <DropdownMenu.Item
                  onSelect={() => switchTo(PERSONAL)}
                  className={itemClass}
                  data-testid="switch-personal"
                >
                  {isPersonal ? <Check aria-hidden="true" /> : <UserRound aria-hidden="true" />}
                  <span className="truncate">{t("work.shell.personal")}</span>
                </DropdownMenu.Item>
              )}
              {orgs.map((o) => (
                <DropdownMenu.Item key={o.id} onSelect={() => switchTo(o.id)} className={itemClass}>
                  {!isPersonal && o.id === picker.orgId ? (
                    <Check aria-hidden="true" />
                  ) : (
                    <Building2 aria-hidden="true" />
                  )}
                  <span className="truncate" dir="auto">
                    {o.name}
                  </span>
                </DropdownMenu.Item>
              ))}
            </>
          )}
          {demo && (
            <>
              {choices > 1 && <DropdownMenu.Separator className="my-1 h-px bg-border" />}
              <DropdownMenu.Label className="flex items-center gap-1.5 px-3 py-1 text-xs text-fg-muted">
                <FlaskConical aria-hidden="true" className="size-3.5" />
                {t("work.shell.demoSwitch")}
              </DropdownMenu.Label>
              {([INDIVIDUAL_DEMO, ...DEMO_PERSONAS] as const).map((p) => (
                <DropdownMenu.Item
                  key={p}
                  disabled={busy !== null}
                  onSelect={(e) => {
                    e.preventDefault();
                    if (p !== currentDemo) void switchDemo(p);
                  }}
                  className={cn(itemClass, p === currentDemo && "font-medium text-green")}
                  data-testid={`switch-demo-${p}`}
                >
                  {busy === p ? (
                    <Spinner className="size-4" />
                  ) : p === currentDemo ? (
                    <Check aria-hidden="true" />
                  ) : p === INDIVIDUAL_DEMO ? (
                    <UserRound aria-hidden="true" />
                  ) : (
                    <Building2 aria-hidden="true" />
                  )}
                  {p === INDIVIDUAL_DEMO
                    ? t("work.shell.demoIndividual")
                    : t(`org.roles.${p}` as TKey)}
                </DropdownMenu.Item>
              ))}
            </>
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
