// Resumable upload to Supabase Storage (TUS 1.0.0, https://supabase.com/docs/guides/storage/uploads/resumable-uploads)
// for original files above one part (6 MB): after a broken connection or a reopened page only the missing parts are sent.
// Small files keep the ordinary upload (one request); so does any file whose resumable upload the server does not accept.
import { supabase } from "@/lib/supabase";

/** Supabase requires parts of exactly 6 MB (the last one may be shorter). */
export const PART = 6 * 1024 * 1024;
const PART_TIMEOUT_MS = 5 * 60_000;
const ENDPOINT = `${import.meta.env.VITE_SUPABASE_URL ?? ""}/storage/v1/upload/resumable`;
const b64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));

/** `status` 0: the connection failed. */
export class UploadError extends Error {
  constructor(
    readonly status: number,
    message = `upload failed (${status})`,
  ) {
    super(message);
  }
}

async function request(url: string, method: string, headers: Record<string, string>, body?: Blob) {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new UploadError(401, "signed out");
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: {
        "Tus-Resumable": "1.0.0",
        Authorization: `Bearer ${data.session.access_token}`,
        ...headers,
      },
      body,
      signal: AbortSignal.timeout(PART_TIMEOUT_MS),
    });
  } catch {
    throw new UploadError(0, "connection lost");
  }
  return res;
}

/**
 * Sends `file` to `path` in the `media` bucket, continuing the upload at `known` when the server still has it.
 * `begun` receives the address of a new upload, so that another page load can continue it.
 */
export async function resumableUpload(
  path: string,
  file: File,
  known: string | undefined,
  begun: (url: string) => void,
): Promise<void> {
  let url = known;
  let offset = 0;
  if (url) {
    const head = await request(url, "HEAD", {});
    if (head.ok) offset = Number(head.headers.get("Upload-Offset") ?? 0);
    // Expired, or finished and removed: a new upload answers which (409 = the file is there).
    else if (head.status >= 500) throw new UploadError(head.status);
    else url = undefined;
  }
  if (!url) {
    const meta = { bucketName: "media", objectName: path, contentType: file.type };
    const res = await request(ENDPOINT, "POST", {
      "Upload-Length": String(file.size),
      "Upload-Metadata": Object.entries(meta)
        .map(([k, v]) => `${k} ${b64(v)}`)
        .join(","),
      "x-upsert": "false",
    });
    if (res.status === 409) return; // the file is already there
    const id = res.headers.get("Location")?.split("/").pop();
    if (res.status !== 201 || !id) throw new UploadError(res.status);
    // Built from our own address: the session is never sent to one that came with an answer.
    url = `${ENDPOINT}/${id}`;
    begun(url);
  }
  while (offset < file.size) {
    const res = await request(
      url,
      "PATCH",
      { "Upload-Offset": String(offset), "Content-Type": "application/offset+octet-stream" },
      file.slice(offset, offset + PART),
    );
    const next = Number(res.headers.get("Upload-Offset"));
    // 409: this part does not follow what the server has (an answer was lost): ask it again where it is.
    if (!res.ok || !(next > offset))
      throw new UploadError(res.ok || res.status === 409 ? 0 : res.status);
    offset = next;
  }
}
