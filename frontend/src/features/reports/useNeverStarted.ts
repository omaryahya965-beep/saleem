import { useEffect, useState } from "react";
import { startFailed } from "@/lib/api/data";
import { NOT_STARTED_GRACE_MS, analysisNeverStarted } from "./model";

type Check = Parameters<typeof analysisNeverStarted>[0] & { id: string };

/** True once a saved check counts as «not started» (nobody asked for it, or asking failed), not as waiting its turn. */
export function useNeverStarted(sub: Check | null | undefined): boolean {
  const [now, setNow] = useState(() => Date.now());
  const waiting = sub?.status === "queued" && !sub.heartbeat_at && !sub.attempts;
  const from = sub ? new Date(sub.created_at).getTime() + NOT_STARTED_GRACE_MS : 0;
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, from - Date.now()) + 50);
    return () => clearTimeout(timer);
  }, [waiting, from]);
  return Boolean(waiting && (startFailed(sub.id) || analysisNeverStarted(sub, now, false)));
}
