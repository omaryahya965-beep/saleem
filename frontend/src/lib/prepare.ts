// What the analysis needs from an uploaded file, made in the browser: the file's hash, its frames (≤ 768 px), a 16 kHz
// audio track, or a PDF's pages. None of the three depends on another, so they run side by side, and the work starts as
// soon as the file is chosen: by the time the form is filled in there is nothing left to wait for. Nothing leaves the
// device here; the upload still starts only when the user asks for the check.
import type { AudioExtraction, ExtractedFrame } from "./extract";
import type { PdfExtraction } from "./pdf";

export type PreparableKind = "video" | "image" | "pdf";
export type PrepareProgress = (done: number, total: number) => void;

export interface PreparedMedia {
  sha256: string;
  frames: ExtractedFrame[];
  audio: AudioExtraction | null;
  pdf: PdfExtraction | null;
}

interface Entry {
  kind: PreparableKind;
  result: Promise<PreparedMedia>;
  progress: [number, number] | null;
  listeners: Set<PrepareProgress>;
}

/** One preparation per chosen file; forgotten with the file itself. */
const entries = new WeakMap<File, Entry>();

export async function sha256Hex(data: Blob | string): Promise<string> {
  const buf = typeof data === "string" ? new TextEncoder().encode(data) : await data.arrayBuffer();
  const hash = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function run(
  file: File,
  kind: PreparableKind,
  onProgress: PrepareProgress,
): Promise<PreparedMedia> {
  const media = async () => {
    if (kind === "pdf")
      return {
        frames: [],
        audio: null,
        pdf: await (await import("./pdf")).extractPdf(file, onProgress),
      };
    const { extractAudioWithProbe, extractFrames, imageToFrame } = await import("./extract");
    if (kind === "image") {
      const frame = await imageToFrame(file);
      return { frames: frame ? [frame] : [], audio: null, pdf: null };
    }
    const [frames, audio] = await Promise.all([
      extractFrames(file, onProgress),
      extractAudioWithProbe(file),
    ]);
    return { frames, audio, pdf: null };
  };
  const [sha256, parts] = await Promise.all([sha256Hex(file), media()]);
  return { sha256, ...parts };
}

/** Prepares `file` once, whoever asks (the form when it is chosen, the upload when it is sent). */
export function prepareMedia(
  file: File,
  kind: PreparableKind,
  onProgress?: PrepareProgress,
): Promise<PreparedMedia> {
  let entry = entries.get(file);
  if (!entry || entry.kind !== kind) {
    const created: Entry = {
      kind,
      progress: null,
      listeners: new Set(),
      result: run(file, kind, (done, total) => {
        created.progress = [done, total];
        for (const l of created.listeners) l(done, total);
      }),
    };
    entries.set(file, created);
    // A failed preparation is not remembered: sending the ad tries again and reports what went wrong.
    created.result.catch(() => {
      if (entries.get(file) === created) entries.delete(file);
    });
    entry = created;
  }
  if (!onProgress) return entry.result;
  const { listeners, progress, result } = entry;
  if (progress) onProgress(...progress);
  listeners.add(onProgress);
  return result.finally(() => listeners.delete(onProgress));
}
