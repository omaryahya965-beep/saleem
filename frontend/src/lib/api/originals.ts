// Original files still on their way to storage while their check is already running. The analysis reads the frames and
// the audio track, which are sent first, so it does not have to wait for the (much larger) original. The report does:
// the server publishes it only once the original is stored, and this module keeps the upload alive across pages.
import { useSyncExternalStore } from "react";

export type OriginalState = "uploading" | "failed" | "stored";
interface Job {
  state: OriginalState;
  /** Also kept in this browser (keptFiles.ts): the upload goes on when SALEEM is opened again. */
  recoverable: boolean;
  /** Dropped once the file is stored, so the tab does not keep it in memory. */
  run: (() => Promise<void>) | null;
}

const jobs = new Map<string, Job>();
const listeners = new Set<() => void>();
const changed = () => {
  for (const l of listeners) l();
};

/** Leaving would cut the upload short: the browser asks first, as it does for any unsaved work. */
const hold = (e: BeforeUnloadEvent) => e.preventDefault();

function start(id: string, job: Job): Promise<void> {
  job.state = "uploading";
  jobs.set(id, job);
  window.addEventListener("beforeunload", hold);
  changed();
  return job.run!()
    .then(
      () => {
        job.state = "stored";
        job.run = null;
      },
      (e: unknown) => {
        job.state = "failed";
        throw e;
      },
    )
    .finally(() => {
      if (![...jobs.values()].some((j) => j.state === "uploading"))
        window.removeEventListener("beforeunload", hold);
      changed();
    });
}

/** Follows an upload in the background. The promise settles with it; a failure is kept for `retryOriginal`. */
export const trackOriginal = (id: string, run: () => Promise<void>, recoverable = false) =>
  start(id, { state: "uploading", run, recoverable });

/** After sign-out: files of the account that left are not kept in memory, nor sent as somebody else. */
export function forgetOriginals() {
  for (const [id, j] of jobs) if (j.state !== "uploading") jobs.delete(id);
  recovered = false;
  changed();
}

// The connection is back: what it interrupted goes on by itself.
if (typeof window !== "undefined")
  window.addEventListener("online", () => {
    for (const [id, j] of jobs) if (j.state === "failed") void retryOriginal(id).catch(() => {});
  });

/** False until this page load has looked for uploads a closed tab left behind (`recoverOriginals`). */
let recovered = false;
export function setRecovered() {
  recovered = true;
  changed();
}

/** Sends the file again after a failure (it is still in this tab's memory). */
export async function retryOriginal(id: string): Promise<void> {
  const job = jobs.get(id);
  if (job?.state === "failed") await start(id, job);
}

export const originalState = (id: string): OriginalState | null => jobs.get(id)?.state ?? null;
export const originalRecoverable = (id: string) => jobs.get(id)?.recoverable === true;

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const useOriginalState = (id: string) =>
  useSyncExternalStore(
    subscribe,
    () => originalState(id),
    () => null,
  );
export const useOriginalsRecovered = () =>
  useSyncExternalStore(
    subscribe,
    () => recovered,
    () => false,
  );
