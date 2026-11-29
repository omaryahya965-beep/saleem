// Media loading for AI requests (provider-neutral). Frames are downloaded once, bounded in size and pinned to the
// configured storage origin, then sent inline (base64) to whichever provider answers.
import { classifyProviderError } from "./errors.ts";
import { ProviderError } from "./types.ts";

export const MAX_FRAME_BYTES = 512 * 1024;
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

export interface InlineMedia {
  mime: string;
  data: string;
}

export function inputError(message: string): never {
  throw new ProviderError(message, false, 400, classifyProviderError(400, message));
}

export function base64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}

async function readLimited(response: Response, max: number): Promise<Uint8Array> {
  if (Number(response.headers.get("content-length") ?? 0) > max) inputError("Frame exceeds the size limit");
  if (!response.body) inputError("Empty media response");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.length;
      if (size > max) inputError("Frame exceeds the size limit");
      chunks.push(chunk.value);
    }
  } finally { await reader.cancel().catch(() => {}); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return bytes;
}

export interface FrameLoaderOptions {
  /** Trusted server configuration (SUPABASE_URL), never taken from an advertisement. Supports local Kong. */
  storageUrl?: string;
  fetch?: typeof fetch;
}

/** Loads one frame (signed storage URL or data: URL) as inline image data. */
export function frameLoader(opts: FrameLoaderOptions = {}) {
  const storageOrigin = opts.storageUrl ? new URL(opts.storageUrl).origin : undefined;
  const fetchMedia = opts.fetch ?? fetch;
  return async (url: string, deadline: number): Promise<InlineMedia> => {
    if (Date.now() >= deadline) throw new ProviderError("frame download deadline exceeded", true, undefined, classifyProviderError(null, ""));
    let mime: string;
    let bytes: Uint8Array;
    if (url.startsWith("data:")) {
      const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(url);
      if (!match || match[2]!.length > MAX_FRAME_BYTES * 4 / 3 + 4) inputError("Unsupported or oversized image frame");
      mime = match[1]!;
      try { bytes = Uint8Array.from(atob(match[2]!), (c) => c.charCodeAt(0)); } catch { return inputError("Invalid image encoding"); }
    } else {
      let parsed: URL;
      try { parsed = new URL(url); } catch { return inputError("Invalid frame URL"); }
      // Pin downloads to the configured backend origin. HTTP is permitted only for an explicitly configured
      // local/self-hosted origin; without one, only Supabase HTTPS hosts are accepted.
      const trusted = storageOrigin ? parsed.origin === storageOrigin : parsed.protocol === "https:" && parsed.hostname.endsWith(".supabase.co");
      if (!trusted || !["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password || !parsed.pathname.startsWith("/storage/v1/object/sign/media/")) inputError("Expected a signed HTTPS or configured local storage frame URL");
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), Math.min(10_000, deadline - Date.now()));
      try {
        const response = await fetchMedia(url, { signal: ctrl.signal, redirect: "error" });
        if (!response.ok) throw new ProviderError("Could not download evidence frame", true, undefined, classifyProviderError(response.status >= 500 ? response.status : null, ""));
        mime = response.headers.get("content-type")?.split(";")[0]?.trim() ?? "";
        bytes = await readLimited(response, MAX_FRAME_BYTES);
      } catch (e) {
        if (e instanceof ProviderError) throw e;
        throw new ProviderError("Could not download evidence frame", true, undefined, classifyProviderError(null, ""));
      } finally { clearTimeout(timer); }
    }
    if (!IMAGE_TYPES.includes(mime) || !bytes.length || bytes.length > MAX_FRAME_BYTES) inputError("Unsupported or oversized image frame");
    return { mime, data: base64(bytes) };
  };
}
