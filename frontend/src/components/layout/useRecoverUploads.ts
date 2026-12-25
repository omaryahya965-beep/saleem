// An upload that a closed tab cut short goes on when SALEEM is opened again in the same browser (keptFiles.ts).
import { useEffect } from "react";
import { toast } from "@/components/ui";
import { useI18n } from "@/i18n";

export function useRecoverUploads(userId: string | null) {
  const { t } = useI18n();
  useEffect(() => {
    if (!userId) return;
    let here = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let wait = 3_000;
    const look = async () => {
      try {
        const { recoverOriginals } = await import("@/lib/api/data");
        if (here && (await recoverOriginals(userId)) && here)
          toast.message(t("flow.processing.uploadContinues"));
      } catch {
        // No connection yet: asked again, less and less often.
        if (here) timer = setTimeout(() => void look(), wait);
        wait = Math.min(wait * 2, 60_000);
      }
    };
    void look();
    return () => {
      here = false;
      clearTimeout(timer);
    };
    // Once per account, not again when the language changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);
}
