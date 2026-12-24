import * as Popover from "@radix-ui/react-dropdown-menu";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CircleCheck, CircleX, MessageSquare } from "lucide-react";
import { useEffect, useRef } from "react";
import { toast } from "@/components/ui";
import { useI18n } from "@/i18n";
import { useAuth } from "@/lib/api/auth";
import { fetchNotifications, markNotificationsRead, type Notification } from "@/lib/api/features";
import { invalidateWorkState } from "@/lib/api/workState";
import { cn } from "@/lib/utils";

function useNotifications() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["notifications", user?.id],
    queryFn: fetchNotifications,
    enabled: Boolean(user),
    refetchInterval: 20_000,
  });
}

export function notificationText(n: Notification, t: ReturnType<typeof useI18n>["t"]) {
  const p = (n.payload ?? {}) as {
    title?: string;
    overall_status?: string;
    decision?: string;
    reviewer?: string;
    version_no?: number;
    verdict?: string;
    org_name?: string;
    approved?: boolean;
    accepted?: boolean;
    final?: boolean;
    step?: string;
    link?: string;
  };
  const title = p.title || t("dashboard.untitled");
  // D184: decisions say what was decided and on which version; condition and partner events have their own text.
  if (n.kind === "review_decided" && p.decision)
    return t(`notif2.decided.${p.final ? "final" : p.decision}` as never, {
      title,
      version: p.version_no ? t("notif2.version", { n: p.version_no }) : "",
    });
  if (n.kind === "conditions_submitted") return t("notif2.conditions_submitted", { title });
  if (n.kind === "correction_ready" && p.accepted)
    return t("notif3.correction_accepted", { title });
  if (n.kind === "comment_mention" || n.kind === "comment_reply" || n.kind === "correction_ready")
    return t(`notif3.${n.kind}` as never, { title });
  if (n.kind === "condition_returned") return t("notif2.condition_returned", { title });
  if (n.kind === "partner_access_decided")
    return t(p.approved ? "notif2.partner_approved" : "notif2.partner_declined", {
      org: p.org_name ?? "",
    });
  if (n.kind === "check_done")
    return t("notifications.done", {
      title: p.title || t("dashboard.untitled"),
      status: p.overall_status ? t(`status.${p.overall_status}` as never) : "",
    });
  if (n.kind === "check_failed")
    return t("notifications.failed", { title: p.title || t("dashboard.untitled") });
  if (n.kind === "share_review")
    return t("notifications.review", {
      reviewer: p.reviewer ?? "",
      decision: t(`share.decision.${p.decision}` as never),
    });
  // The remaining kinds have a sentence of their own under `notif`; a kind this version does not know is «new».
  const key = `notif.${n.kind}`;
  const said = t(key as never, { title, step: p.step ?? "", link: p.link ?? "" });
  return said === key ? t("notifications.generic") : said;
}

/** Where a notification leads: the advertisement (and its version) when known, else the check, else home. */
function notificationLink(n: Notification) {
  const p = (n.payload ?? {}) as { promotion_id?: string; version_no?: number };
  if (p.promotion_id)
    return {
      to: "/promotions/$id" as const,
      params: { id: p.promotion_id },
      search: p.version_no ? { v: p.version_no } : {},
    };
  if (n.submission_id) return { to: "/checks/$id" as const, params: { id: n.submission_id } };
  return { to: "/dashboard" as const };
}

/** Bell with unread count; shows a toast for notifications that arrive while the app is open. */
export function NotificationsBell() {
  const { t, formatDate } = useI18n();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const q = useNotifications();
  const seen = useRef<Set<string> | null>(null);
  const unread = (q.data ?? []).filter((n) => !n.read_at);

  useEffect(() => {
    if (!q.data) return;
    if (seen.current === null) {
      seen.current = new Set(q.data.map((n) => n.id));
      return;
    }
    const fresh = q.data.filter((n) => !seen.current!.has(n.id));
    // Something changed elsewhere (the pipeline, a colleague, the other side of a review): refresh the lists and
    // counters once, and below the advertisement each notification is about if it is open.
    if (fresh.length) invalidateWorkState(qc);
    for (const n of fresh) {
      seen.current.add(n.id);
      const ok = n.kind !== "check_failed";
      (ok ? toast.success : toast.error)(notificationText(n, t), {
        action: n.submission_id
          ? {
              label: t("common.open"),
              onClick: () => void navigate({ to: "/checks/$id", params: { id: n.submission_id! } }),
            }
          : undefined,
      });
      const pid = (n.payload as { promotion_id?: string } | null)?.promotion_id;
      if (pid) void qc.invalidateQueries({ queryKey: ["promotion", pid] });
    }
  }, [q.data, t, navigate, qc]);

  const count = unread.length > 9 ? "9+" : String(unread.length || "");
  return (
    <Popover.Root
      onOpenChange={(open) => {
        if (!open && unread.length)
          // Not saved (e.g. offline): they stay unread and are marked the next time the list is closed.
          void markNotificationsRead(unread.map((n) => n.id)).then(
            () => q.refetch(),
            () => {},
          );
      }}
    >
      <Popover.Trigger
        aria-label={t("notifications.title") + (count ? `: ${count}` : "")}
        className="relative grid size-11 place-items-center rounded-full hover:bg-line/60"
      >
        <Bell aria-hidden="true" className="size-5" />
        {count && (
          <span className="tabular absolute end-1.5 top-1.5 grid min-w-4.5 place-items-center rounded-full bg-red px-1 text-[11px] leading-4.5 font-bold text-white">
            {count}
          </span>
        )}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={6}
          className="z-50 w-[min(92vw,360px)] rounded-md border border-border bg-surface p-1.5 shadow-overlay"
        >
          <p className="px-3 py-2 text-sm font-bold">{t("notifications.title")}</p>
          {(q.data ?? []).length === 0 ? (
            <p className="px-3 pb-3 text-sm text-fg-muted">{t("notifications.empty")}</p>
          ) : (
            <div className="max-h-96 overflow-y-auto">
              {(q.data ?? []).map((n) => {
                const Icon =
                  n.kind === "check_failed"
                    ? CircleX
                    : n.kind === "share_review"
                      ? MessageSquare
                      : CircleCheck;
                return (
                  <Popover.Item key={n.id} asChild>
                    <Link
                      {...notificationLink(n)}
                      className={cn(
                        "flex gap-3 rounded-sm px-3 py-2.5 text-sm outline-none data-[highlighted]:bg-sunken",
                        !n.read_at && "bg-green-bg/50",
                      )}
                    >
                      <Icon
                        aria-hidden="true"
                        className={cn(
                          "mt-0.5 size-4 shrink-0",
                          n.kind === "check_failed" ? "text-red" : "text-green",
                        )}
                      />
                      <span className="min-w-0">
                        <span className="block text-fg">{notificationText(n, t)}</span>
                        <span className="text-xs text-fg-muted">
                          {formatDate(n.created_at, true)}
                        </span>
                      </span>
                    </Link>
                  </Popover.Item>
                );
              })}
            </div>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
