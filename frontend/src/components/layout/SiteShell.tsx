import { useRouterState } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Suspense, useEffect, useRef, type ReactNode } from "react";
import { PublicLayout } from "@/features/public/PublicChrome";
import { useI18n } from "@/i18n";
import { useAuth } from "@/lib/api/auth";
import { AppFrame, hasPublicFrame } from "./siteFrame";

/** Site chrome: the marketing frame of the public pages, or the app's own frame (AppFrame). */
export function SiteShell({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  // A different signed-in user (e.g. switching demo roles) must never see the previous user's cached data or role.
  const qc = useQueryClient();
  const lastUser = useRef(user?.id);
  useEffect(() => {
    if (lastUser.current && lastUser.current !== user?.id) qc.clear();
    lastUser.current = user?.id;
  }, [user?.id, qc]);
  const publicFrame = hasPublicFrame(pathname, Boolean(user));
  const wasSignedIn = useRef(false);
  if (user) wasSignedIn.current = true;
  // The app's frame names the browser tab after the page; leaving it, the name goes back to the brand.
  useEffect(() => {
    if (wasSignedIn.current && publicFrame) document.title = t("brand.name");
  }, [user, publicFrame, t]);

  if (publicFrame) return <PublicLayout>{children}</PublicLayout>;
  return (
    <Suspense fallback={<div className="min-h-dvh bg-paper" />}>
      <AppFrame>{children}</AppFrame>
    </Suspense>
  );
}
