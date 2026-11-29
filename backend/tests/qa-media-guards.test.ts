// QA (final polish): restores guard coverage that lived in the removed gemini.test.ts / gemini-v2.test.ts and was not
// carried into ai-chain.test.ts: evidence-frame downloads are pinned to the configured storage origin (SSRF), bounded
// in size and type, and model transcripts are validated (ordered, non-overlapping, inside the clip).
import { describe, expect, it } from "vitest";
import { frameLoader, MAX_FRAME_BYTES } from "../supabase/functions/_shared/providers/media.ts";
import { parseTranscript } from "../supabase/functions/_shared/providers/transcript.ts";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
const later = () => Date.now() + 30_000;
const okFetch = (type = "image/jpeg", body: Uint8Array = JPEG, headers: Record<string, string> = {}) => {
  const calls: string[] = [];
  const fn = (async (u: string | URL) => {
    calls.push(String(u));
    return new Response(body, { status: 200, headers: { "content-type": type, ...headers } });
  }) as typeof fetch;
  return { fn, calls };
};
const SIGNED = "/storage/v1/object/sign/media/u1/s1/frame-0.jpg?token=t";

describe("frameLoader: evidence frames (SSRF and size guards)", () => {
  it("downloads a signed frame from the configured storage origin only", async () => {
    const { fn, calls } = okFetch();
    const load = frameLoader({ storageUrl: "http://127.0.0.1:54321", fetch: fn });
    const out = await load(`http://127.0.0.1:54321${SIGNED}`, later());
    expect(out.mime).toBe("image/jpeg");
    expect(calls).toHaveLength(1);
  });

  it("refuses other origins, metadata addresses, credentials, non-media paths and non-HTTP schemes before any request", async () => {
    const { fn, calls } = okFetch();
    const load = frameLoader({ storageUrl: "http://127.0.0.1:54321", fetch: fn });
    for (const u of [
      `http://169.254.169.254${SIGNED}`,
      `http://127.0.0.1:5432${SIGNED}`,
      `http://user:pw@127.0.0.1:54321${SIGNED}`,
      "http://127.0.0.1:54321/rest/v1/profiles",
      "http://127.0.0.1:54321/storage/v1/object/public/media/x.jpg",
      "file:///etc/passwd",
      "not a url",
    ])
      await expect(load(u, later()), u).rejects.toThrow();
    expect(calls).toEqual([]);
  });

  it("without a configured origin only HTTPS *.supabase.co signed URLs are accepted", async () => {
    const { fn, calls } = okFetch();
    const load = frameLoader({ fetch: fn });
    await expect(load(`http://abc.supabase.co${SIGNED}`, later())).rejects.toThrow();
    await expect(load(`https://abc.supabase.co.evil.com${SIGNED}`, later())).rejects.toThrow();
    await expect(load(`https://evil.com${SIGNED}`, later())).rejects.toThrow();
    expect(calls).toEqual([]);
    await expect(load(`https://abc.supabase.co${SIGNED}`, later())).resolves.toMatchObject({ mime: "image/jpeg" });
  });

  it("rejects oversized or non-image responses and data URLs", async () => {
    const big = new Uint8Array(MAX_FRAME_BYTES + 1);
    const origin = "http://127.0.0.1:54321";
    await expect(frameLoader({ storageUrl: origin, fetch: okFetch("image/jpeg", big).fn })(`${origin}${SIGNED}`, later())).rejects.toThrow(/size/);
    await expect(
      frameLoader({ storageUrl: origin, fetch: okFetch("image/jpeg", JPEG, { "content-length": String(MAX_FRAME_BYTES + 1) }).fn })(`${origin}${SIGNED}`, later()),
    ).rejects.toThrow(/size/);
    await expect(frameLoader({ storageUrl: origin, fetch: okFetch("text/html").fn })(`${origin}${SIGNED}`, later())).rejects.toThrow();
    await expect(frameLoader({ storageUrl: origin, fetch: okFetch("image/svg+xml").fn })(`${origin}${SIGNED}`, later())).rejects.toThrow();
    const load = frameLoader({ storageUrl: origin, fetch: okFetch().fn });
    await expect(load("data:image/svg+xml;base64,PHN2Zz4=", later())).rejects.toThrow();
    await expect(load(`data:image/png;base64,${"A".repeat(Math.ceil((MAX_FRAME_BYTES * 4) / 3) + 8)}`, later())).rejects.toThrow();
    await expect(load("data:image/jpeg;base64,/9j/2Q==", later())).resolves.toMatchObject({ mime: "image/jpeg" });
  });

  it("never follows redirects and stops at the deadline", async () => {
    let init: RequestInit | undefined;
    const fn = (async (_u: string | URL, i?: RequestInit) => {
      init = i;
      return new Response(JPEG, { headers: { "content-type": "image/jpeg" } });
    }) as typeof fetch;
    const origin = "http://127.0.0.1:54321";
    await frameLoader({ storageUrl: origin, fetch: fn })(`${origin}${SIGNED}`, later());
    expect(init?.redirect).toBe("error");
    await expect(frameLoader({ storageUrl: origin, fetch: fn })(`${origin}${SIGNED}`, Date.now() - 1)).rejects.toThrow(/deadline/);
  });
});

describe("parseTranscript: model transcripts are validated, never trusted", () => {
  const seg = (start: number, end: number, text = "نص") => ({ start, end, text });
  const json = (segments: unknown[], requires_human_review = false) => JSON.stringify({ segments, requires_human_review });

  it("accepts ordered segments and propagates uncertainty to human review", () => {
    const r = parseTranscript(json([seg(0, 2), { ...seg(2, 4), uncertain: true }]));
    expect(r.segments).toHaveLength(2);
    expect(r.requires_human_review).toBe(true);
  });

  it("rejects reversed, overlapping, out-of-clip, empty or malformed segments", () => {
    for (const bad of [
      json([seg(2, 1)]),
      json([seg(0, 3), seg(2, 4)]),
      json([seg(-1, 1)]),
      json([seg(0, 200)]),
      json([seg(0, 1, "   ")]),
      JSON.stringify({ segments: [seg(0, 1)] }),
      "not json",
    ])
      expect(() => parseTranscript(bad), bad).toThrow();
  });

  it("silence is an empty transcript, not a fabricated segment", () => {
    expect(parseTranscript(json([], true))).toEqual({ segments: [], requires_human_review: true });
  });
});
