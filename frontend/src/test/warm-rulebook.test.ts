// QA round 3: everything the rulebook page waits for starts together, for visitors who are not signed in too. The packs
// used to be asked for only by the page itself, one round trip after the rest.
import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

const asked = vi.hoisted(() => [] as string[]);
vi.mock("@/lib/supabase", () => {
  const q: Record<string, unknown> = {};
  for (const k of ["select", "eq", "order", "limit"]) q[k] = () => q;
  q["then"] = (r: (v: unknown) => void) => r({ data: [], error: null });
  return {
    supabase: { from: (t: string) => (asked.push(t), q), rpc: vi.fn() },
  };
});
vi.mock("@/lib/api/auth", () => ({ getSession: () => Promise.resolve(null) }));
import { warm } from "@/lib/api/warm";

describe("warm(/rules)", () => {
  it("asks for the rules, their sources and their packs at once, signed out", async () => {
    const qc = new QueryClient();
    const done = warm(qc, "/rules", {}, true);
    expect(qc.isFetching()).toBe(3); // before the session is even known
    await done;
    expect([...new Set(asked)].sort()).toEqual([
      "regulatory_sources",
      "rule_packs",
      "rulebook_versions",
      "rules",
    ]);
    for (const key of [["rulebook"], ["sources"], ["rule-packs"]])
      expect(qc.getQueryState(key), key[0]).toBeDefined();
    expect(qc.getQueryState(["orgs"])).toBeUndefined();
  });
});
