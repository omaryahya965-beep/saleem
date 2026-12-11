// R18: the profile save is an UPDATE of the caller's row (authenticated has no grant on profiles.id, so the old
// upsert failed 42501 on every save). Zero rows updated is an error, not a silent success.
import { beforeEach, describe, expect, it, vi } from "vitest";

const calls: { op: string; args: unknown[] }[] = [];
let result: { error: { message: string; code?: string } | null; count: number | null } = {
  error: null,
  count: 1,
};
const builder = {
  update: (...args: unknown[]) => (calls.push({ op: "update", args }), builder),
  upsert: (...args: unknown[]) => (calls.push({ op: "upsert", args }), builder),
  eq: (...args: unknown[]) => (calls.push({ op: "eq", args }), Promise.resolve(result)),
};
vi.mock("@/lib/supabase", () => ({
  IS_DEMO_MODE: false,
  supabase: { from: (t: string) => (calls.push({ op: "from", args: [t] }), builder) },
}));
const { updateProfile } = await import("@/lib/api/data");

const patch = {
  display_name: "سارة",
  mawthooq_license_no: null,
  platforms: ["instagram"],
} as never;

describe("updateProfile (R18)", () => {
  beforeEach(() => {
    calls.length = 0;
    result = { error: null, count: 1 };
  });

  it("updates the caller's row only (no upsert, no id in the payload)", async () => {
    await updateProfile("u1", patch);
    expect(calls.map((c) => c.op)).toEqual(["from", "update", "eq"]);
    expect(calls[0]!.args).toEqual(["profiles"]);
    expect(calls[1]!.args[0]).toEqual(patch);
    expect(calls[1]!.args[0]).not.toHaveProperty("id");
    expect(calls[2]!.args).toEqual(["id", "u1"]);
  });

  it("surfaces a database error and a zero-row update", async () => {
    result = { error: { message: "permission denied", code: "42501" }, count: null };
    await expect(updateProfile("u1", patch)).rejects.toThrow();
    result = { error: null, count: 0 };
    await expect(updateProfile("u1", patch)).rejects.toThrow();
  });
});
