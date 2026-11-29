// QA (final polish): AI spending protection. The demo daily cap and the hourly caps are passed to ai_reserve on every
// job; a misconfigured environment value must never disable them (the removed rate-limit.test.ts covered the old
// analysis-only limit; this covers its replacement in _shared/usage.ts).
import { describe, expect, it } from "vitest";
import { capFromEnv, DEFAULT_DEMO_DAILY_CAP, DEFAULT_HOURLY_CAP, reserve, usageCaps } from "../supabase/functions/_shared/usage.ts";

describe("AI caps from the environment", () => {
  it("0, negative, empty or garbage values fall back to the default; they never disable a cap", () => {
    for (const raw of [undefined, "", "0", "-5", "abc", "NaN", "Infinity"]) expect(capFromEnv(raw, 40), String(raw)).toBe(40);
    expect(capFromEnv("12", 40)).toBe(12);
    expect(capFromEnv("7.9", 40)).toBe(7);
  });

  it("analysis reads ANALYZE_RATE_LIMIT_PER_HOUR, every other capability AI_HOURLY_LIMIT; the demo cap is shared", () => {
    const env = (k: string) => ({ DEMO_AI_DAILY_LIMIT: "5", ANALYZE_RATE_LIMIT_PER_HOUR: "3", AI_HOURLY_LIMIT: "9" })[k];
    expect(usageCaps(env, "analysis")).toEqual({ demoDailyCap: 5, hourlyCap: 3 });
    expect(usageCaps(env, "ask")).toEqual({ demoDailyCap: 5, hourlyCap: 9 });
    expect(usageCaps(() => undefined, "video")).toEqual({ demoDailyCap: DEFAULT_DEMO_DAILY_CAP, hourlyCap: DEFAULT_HOURLY_CAP });
  });

  it("every reservation sends both caps to ai_reserve and a demo refusal is passed through", async () => {
    const calls: Record<string, unknown>[] = [];
    const db = {
      rpc: async (_fn: string, args?: Record<string, unknown>) => {
        calls.push(args ?? {});
        return { data: { ok: false, reason: "demo_quota", limit: 5 }, error: null };
      },
    };
    const env = (k: string) => ({ DEMO_AI_DAILY_LIMIT: "5" })[k];
    const r = await reserve(db, env, { capability: "analysis", user: "u", org: "o", ref: "s" });
    expect(r).toMatchObject({ ok: false, reason: "demo_quota", code: "code:demo_quota", status: 429, limit: 5 });
    expect(calls[0]).toMatchObject({ _demo_daily_cap: 5, _hourly_cap: DEFAULT_HOURLY_CAP, _capability: "analysis" });
  });

  it("an unknown refusal reason or an RPC error fails closed outside the test provider", async () => {
    const odd = { rpc: async () => ({ data: { ok: false, reason: "free_for_all" }, error: null }) };
    expect(await reserve(odd, () => undefined, { capability: "ask", user: "u", org: null, ref: null })).toMatchObject({ ok: false, reason: "usage_unavailable", status: 503 });
    const broken = { rpc: async () => ({ data: null, error: { message: "permission denied" } }) };
    expect(await reserve(broken, () => undefined, { capability: "ask", user: "u", org: null, ref: null })).toMatchObject({ ok: false, reason: "usage_unavailable" });
  });
});
