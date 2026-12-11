// ARC-D1/N1: `findings` has two FKs to `submissions`, so every submissions → findings embed must name its FK, or
// PostgREST rejects the query (PGRST201). The PDPL export is all-or-nothing: any failed part throws.
import { beforeEach, describe, expect, it, vi } from "vitest";

const selects: { table: string; select: string }[] = [];
let failTable: string | null = null;
function builder(table: string) {
  const res = () =>
    Promise.resolve(
      failTable === table
        ? { data: null, error: { message: "embedding is ambiguous", code: "PGRST201" } }
        : { data: table === "profiles" ? { id: "u1" } : [], error: null },
    );
  const b: Record<string, unknown> = {};
  for (const m of ["eq", "order", "in", "is", "limit"]) b[m] = () => b;
  b["select"] = (s: string) => (selects.push({ table, select: s }), b);
  b["maybeSingle"] = res;
  b["single"] = res;
  b["then"] = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => res().then(ok, ko);
  return b;
}
vi.mock("@/lib/supabase", () => ({
  IS_DEMO_MODE: false,
  supabase: { from: (t: string) => builder(t), rpc: vi.fn(), functions: { invoke: vi.fn() } },
}));
const { fetchBatch, exportMyData } = await import("@/lib/api/features");

const findingsEmbeds = () =>
  selects
    .filter((s) => s.table === "submissions")
    .flatMap((s) => s.select.match(/findings[^(]*\(/g) ?? []);

describe("submissions → findings embeds (ARC-D1/N1)", () => {
  beforeEach(() => {
    selects.length = 0;
    failTable = null;
  });

  it("fetchBatch names the FK", async () => {
    await fetchBatch("b1").catch(() => null);
    expect(findingsEmbeds()).toEqual(["findings!findings_submission_id_fkey("]);
  });

  it("exportMyData names the FK", async () => {
    await exportMyData("u1");
    expect(findingsEmbeds()).toEqual(["findings!findings_submission_id_fkey("]);
  });

  it("exportMyData throws when any part fails, never a partial export", async () => {
    failTable = "submissions";
    await expect(exportMyData("u1")).rejects.toThrow();
    failTable = "notifications";
    await expect(exportMyData("u1")).rejects.toThrow();
  });
});
