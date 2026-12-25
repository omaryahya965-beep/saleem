// Round 4: what is sent when. The analysis may start before the original file has finished uploading only when it does
// not need it, and a check is never reported as stored when its original is not.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NewSubmissionInput } from "@/lib/api/data";

const log: string[] = [];
const m = vi.hoisted(() => ({
  upload: vi.fn(),
  insert: vi.fn(),
  invoke: vi.fn(),
  prepared: vi.fn(),
  row: vi.fn(),
  rows: vi.fn(),
  kept: new Map<string, import("@/lib/api/keptFiles").KeptFile>(),
}));
vi.mock("@/lib/api/keptFiles", () => ({
  keepFile: async (f: import("@/lib/api/keptFiles").KeptFile) => m.kept.set(f.id, f),
  dropFile: async (id: string) => m.kept.delete(id),
  keptFile: async (id: string) => m.kept.get(id) ?? null,
  keptFiles: async (userId: string) => [...m.kept.values()].filter((f) => f.userId === userId),
}));
vi.mock("@/lib/supabase", () => ({
  IS_DEMO_MODE: false,
  supabase: {
    auth: { getSession: async () => ({ data: { session: { access_token: "session" } } }) },
    storage: { from: () => ({ upload: m.upload }) },
    from: () => ({
      insert: m.insert,
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: m.row(), error: null }) }),
        in: async () => {
          const rows = m.rows();
          return rows ? { data: rows, error: null } : { data: null, error: { message: "network" } };
        },
      }),
    }),
    functions: { invoke: m.invoke },
  },
}));
vi.mock("@/lib/prepare", async (orig) => ({
  ...(await orig<typeof import("@/lib/prepare")>()),
  prepareMedia: m.prepared,
}));

const { createSubmission, recoverOriginals } = await import("@/lib/api/data");
const { forgetOriginals, originalState, retryOriginal, useOriginalsRecovered } =
  await import("@/lib/api/originals");
const { renderHook } = await import("@testing-library/react");
const { PART } = await import("@/lib/api/resumable");

const audio = (p95: number, wav: Blob | null = new Blob([new Uint8Array(160_044)])) => ({
  wav,
  probe: { has_audio: true, verdict: "uncertain", speech_score: 0.5, stats: { p95_db: p95 } },
});
const background = { originalInBackground: true };
const input = (kind: "video" | "image" = "video") =>
  ({
    userId: "u1",
    kind,
    file: new File(["original"], kind === "video" ? "ad.mp4" : "ad.jpg", {
      type: kind === "video" ? "video/mp4" : "image/jpeg",
    }),
    poster: null,
    durationSeconds: 5,
    textContent: "",
    caption: "",
    title: "t",
    licenseNo: "",
    parentId: null,
  }) as unknown as NewSubmissionInput;

let finishOriginal: (r: { error: { message: string; statusCode?: string } | null }) => void;
beforeEach(() => {
  log.length = 0;
  m.kept.clear();
  vi.clearAllMocks();
  const frames = [
    { t: 0, blob: new Blob(["a"]) },
    { t: 1, blob: new Blob(["b"]) },
  ];
  m.prepared.mockResolvedValue({ sha256: "h", frames, audio: audio(-20), pdf: null });
  m.row.mockReturnValue({ status: "analyzing", error_message: null });
  m.insert.mockImplementation(async () => (log.push("insert"), { error: null }));
  m.invoke.mockImplementation(async () => (log.push("analyze"), { error: null }));
  m.upload.mockImplementation((path: string) => {
    log.push(path.split("/").slice(2).join("/"));
    if (!path.includes("original")) return Promise.resolve({ error: null });
    return new Promise((r) => (finishOriginal = r));
  });
});
const settle = () => new Promise((r) => setTimeout(r, 0));

describe("creating a check", () => {
  it("starts the analysis once its inputs are stored, while the original is still uploading", async () => {
    const id = await createSubmission(input(), undefined, background);
    expect(log.slice(0, 3).sort()).toEqual([
      "audio.wav",
      "frames/0000000.jpg",
      "frames/0001000.jpg",
    ]);
    expect(log.slice(3)).toEqual(["insert", "analyze", "original.mp4"]);
    expect(originalState(id)).toBe("uploading");
    finishOriginal({ error: null });
    await settle();
    expect(originalState(id)).toBe("stored");
    expect(log.filter((x) => x === "analyze")).toHaveLength(1);
  });

  it.each([
    ["waits for the file", "queued", "code:upload_incomplete", 2],
    ["was closed by the watchdog during a slow upload", "failed", "code:stuck_timeout", 2],
    ["failed for another reason", "failed", "code:provider_overloaded", 1],
    ["was cancelled", "failed", "cancelled_by_user", 1],
  ])(
    "once the original is stored, a check that %s",
    async (_why, status, error_message, starts) => {
      m.row.mockReturnValue({ status, error_message });
      await createSubmission(input(), undefined, background);
      finishOriginal({ error: null });
      await settle();
      expect(log.filter((x) => x === "analyze")).toHaveLength(starts);
    },
  );

  it("asks again when the connection drops just as the waiting check should go on", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.useFakeTimers();
    try {
      m.row.mockReturnValue({ status: "queued", error_message: "code:upload_incomplete" });
      const id = await createSubmission(input(), undefined, background);
      m.invoke.mockImplementationOnce(async () => ({ error: { message: "network" } }));
      finishOriginal({ error: null });
      await vi.advanceTimersByTimeAsync(100);
      expect(originalState(id)).toBe("uploading");
      expect(m.invoke).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(2_000);
      expect(m.invoke).toHaveBeenCalledTimes(3);
      expect(originalState(id)).toBe("stored");
    } finally {
      vi.useRealTimers();
    }
  });

  it("a file that is already in storage counts as sent", async () => {
    const id = await createSubmission(input(), undefined, background);
    finishOriginal({ error: { message: "The resource already exists", statusCode: "409" } });
    await settle();
    expect(originalState(id)).toBe("stored");
  });

  it.each([
    ["the browser made no audio track", audio(-20, null)],
    ["the track is nearly silent (the server compares it with the original)", audio(-58)],
    ["the track is much shorter than the clip", audio(-20, new Blob([new Uint8Array(40_000)]))],
  ])("sends the original first when %s", async (_why, a) => {
    m.prepared.mockResolvedValue({
      sha256: "h",
      frames: [{ t: 0, blob: new Blob(["a"]) }],
      audio: a,
      pdf: null,
    });
    const created = createSubmission(input(), undefined, background);
    await settle();
    expect(log).toContain("original.mp4");
    expect(log).not.toContain("insert");
    finishOriginal({ error: null });
    await created;
    expect(log.slice(-2)).toEqual(["insert", "analyze"]);
  });

  it("everywhere else (bulk, studio, corrections) a refused original creates nothing", async () => {
    const created = createSubmission(input("image"));
    created.catch(() => {});
    await settle();
    finishOriginal({ error: { message: "mime type not supported", statusCode: "415" } });
    await expect(created).rejects.toThrow();
    expect(log).not.toContain("insert");
  });

  it.each([
    ["no type", new File(["x"], "ad.mp4")],
    ["a name without an extension", new File(["x"], "إعلان", { type: "video/mp4" })],
  ])("a file with %s is stored before anything is created", async (_why, file) => {
    const created = createSubmission({ ...input(), file }, undefined, background);
    await settle();
    expect(log).not.toContain("insert");
    finishOriginal({ error: null });
    await created;
    expect(log).toContain("insert");
  });

  it("keeps a refused original for a retry and says so", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const id = await createSubmission(input(), undefined, background);
    finishOriginal({ error: { message: "too large", statusCode: "413" } });
    await settle();
    expect(originalState(id)).toBe("failed");
    const again = retryOriginal(id);
    await settle();
    finishOriginal({ error: null });
    await again;
    expect(originalState(id)).toBe("stored");
  });
});

describe("an upload that a closed tab cut short", () => {
  const left = (over = {}) => {
    const f = {
      id: crypto.randomUUID(),
      userId: "u1",
      path: "u1/x/original.mp4",
      file: new File(["original"], "ad.mp4", { type: "video/mp4" }),
      savedAt: Date.now(),
      ...over,
    };
    m.kept.set(f.id, f);
    return f;
  };

  it("keeps the file until storage has it, and lets it go then", async () => {
    const id = await createSubmission(input(), undefined, background);
    expect(m.kept.get(id)?.path).toBe(`u1/${id}/original.mp4`);
    finishOriginal({ error: null });
    await settle();
    expect(m.kept.size).toBe(0);
  });

  it("does not keep the file of a check that could not be created", async () => {
    m.insert.mockResolvedValue({ error: { message: "refused" } });
    await expect(createSubmission(input(), undefined, background)).rejects.toThrow();
    expect(m.kept.size).toBe(0);
  });

  it("goes on when SALEEM is opened again, and the waiting check with it", async () => {
    const f = left();
    m.rows.mockReturnValue([
      { id: f.id, status: "queued", error_message: "code:upload_incomplete" },
    ]);
    m.row.mockReturnValue({ status: "queued", error_message: "code:upload_incomplete" });
    expect(await recoverOriginals("u1")).toBe(1);
    expect(originalState(f.id)).toBe("uploading");
    expect(log).not.toContain("analyze");
    finishOriginal({ error: null });
    await settle();
    expect(log).toEqual(["original.mp4", "analyze"]);
    expect(originalState(f.id)).toBe("stored");
    expect(m.kept.size).toBe(0);
  });

  it("does not say that the file is not here while the server could not be asked", async () => {
    forgetOriginals();
    const f = left();
    m.rows.mockReturnValue(null);
    await expect(recoverOriginals("u1")).rejects.toThrow();
    expect(renderHook(useOriginalsRecovered).result.current).toBe(false);
    expect(m.kept.has(f.id)).toBe(true);
    m.rows.mockReturnValue([{ id: f.id, status: "analyzing", error_message: null }]);
    expect(await recoverOriginals("u1")).toBe(1);
    expect(renderHook(useOriginalsRecovered).result.current).toBe(true);
    finishOriginal({ error: null });
    await settle();
  });

  it("never starts an analysis for a check that failed for another reason", async () => {
    const f = left();
    const row = { status: "failed", error_message: "code:provider_overloaded" };
    m.rows.mockReturnValue([{ id: f.id, ...row }]);
    m.row.mockReturnValue(row);
    await recoverOriginals("u1");
    finishOriginal({ error: null });
    await settle();
    expect(log).toEqual(["original.mp4"]);
  });

  it.each([
    ["cancelled", { status: "failed", error_message: "cancelled_by_user" }],
    ["finished", { status: "done", error_message: null }],
    ["whose file was deleted", { status: "failed", media_deleted_at: "2026-12-25" }],
  ])("sends nothing for a check that was %s, and forgets the file", async (_why, row) => {
    const f = left();
    m.rows.mockReturnValue([{ id: f.id, ...row }]);
    expect(await recoverOriginals("u1")).toBe(0);
    expect(log).toEqual([]);
    expect(m.kept.size).toBe(0);
  });

  it("leaves a check that another tab is creating right now, and other accounts' files", async () => {
    const young = left();
    const old = left({ savedAt: Date.now() - 3_600_000 });
    const other = left({ userId: "u2" });
    m.rows.mockReturnValue([]);
    expect(await recoverOriginals("u1")).toBe(0);
    expect([...m.kept.keys()].sort()).toEqual([young.id, other.id].sort());
    expect(m.kept.has(old.id)).toBe(false);
  });

  describe("larger than one part", () => {
    const big = () => {
      const file = new File([new Uint8Array(PART * 2 + 10)], "ad.mp4", { type: "video/mp4" });
      return { ...input(), file };
    };
    /** A storage server that speaks TUS; `drop` breaks the connection at that request. */
    const server = (drop: (n: number) => boolean = () => false) => {
      let offset = 0;
      let n = 0;
      const calls: string[] = [];
      vi.stubGlobal(
        "fetch",
        vi.fn(async (_url: string, init: { method: string; body?: Blob }) => {
          calls.push(init.method);
          if (drop(++n)) throw new TypeError("network");
          if (init.method === "POST")
            return new Response(null, { status: 201, headers: { Location: "http://other/x/abc" } });
          if (init.method === "PATCH") offset += init.body!.size;
          return new Response(null, { headers: { "Upload-Offset": String(offset) } });
        }),
      );
      return calls;
    };

    it("is sent in parts, and only the missing ones after the connection broke", async () => {
      vi.useFakeTimers();
      try {
        const calls = server((n) => n === 3);
        const id = await createSubmission(big(), undefined, background);
        await vi.advanceTimersByTimeAsync(3_000);
        expect(calls).toEqual(["POST", "PATCH", "PATCH", "HEAD", "PATCH", "PATCH"]);
        expect(originalState(id)).toBe("stored");
        expect(log).not.toContain("original.mp4");
        // The session only ever goes to our own server.
        for (const [url] of vi.mocked(fetch).mock.calls)
          expect(String(url)).toContain("/storage/v1/upload/resumable");
      } finally {
        vi.useRealTimers();
        vi.unstubAllGlobals();
      }
    });

    it("goes in one piece at last when something on the way blocks only the parts", async () => {
      vi.useFakeTimers();
      try {
        const calls = server((n) => n > 1);
        const id = await createSubmission(big(), undefined, background);
        await vi.advanceTimersByTimeAsync(20_000);
        expect(calls.filter((c) => c === "POST")).toHaveLength(1);
        expect(log).toContain("original.mp4");
        finishOriginal({ error: null });
        await vi.advanceTimersByTimeAsync(10);
        expect(originalState(id)).toBe("stored");
      } finally {
        vi.useRealTimers();
        vi.unstubAllGlobals();
      }
    });

    it("goes in one piece when the server does not accept parts", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => new Response(null, { status: 404 })),
      );
      try {
        const id = await createSubmission(big(), undefined, background);
        await vi.waitFor(() => expect(log).toContain("original.mp4"));
        finishOriginal({ error: null });
        await vi.waitFor(() => expect(originalState(id)).toBe("stored"));
      } finally {
        vi.unstubAllGlobals();
      }
    });
  });
});
