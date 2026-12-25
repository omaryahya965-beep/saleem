// AI usage metering (C1, D235). Every user-visible AI job reserves its allowance with ai_reserve BEFORE any provider
// call and settles it with ai_settle afterwards, through the service-role client (both RPCs are service_role only).
//
// - Idempotent per (_ref, capability): a resume, a browser retry or a provider fallback of the same job reuses the
//   reservation, so it costs the allowance once but cannot bypass the limits either.
// - Fails CLOSED: if ai_reserve errors (or answers something unreadable) the job is refused with
//   code:usage_unavailable. Only under SALEEM_TEST_PROVIDER=deterministic (isolated test stack, never hosted) does an
//   RPC error let the job run unmetered, so local flows keep working before the metering migration is applied.
// - Settlement records real provider consumption whatever happened: "failed" keeps tokens and cost (it does not count
//   against the allowance), and a job where no provider request was made is "released".
//
// User-facing refusal codes (one form everywhere): `code:<reason>` in an HTTP error body or submissions.error_message,
// with reason one of demo_quota | quota_exceeded | rate_limited | plan_feature_missing | usage_unavailable.
// Ask SALEEM keeps its existing 200 response with `limited: <reason>` (bare), which its page already translates.
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.117.3";
import type { Ledger } from "./providers/ledger.ts";
import { testProviderMode } from "./providers/deterministic.ts";

export type Capability = "analysis" | "ask" | "script" | "correction" | "voice" | "image" | "video" | "rule_draft" | "rule_test";
export type RefusalReason = "demo_quota" | "quota_exceeded" | "rate_limited" | "plan_feature_missing" | "usage_unavailable";

export const REFUSAL_STATUS: Record<RefusalReason, number> = {
  demo_quota: 429,
  quota_exceeded: 429,
  rate_limited: 429,
  plan_feature_missing: 403,
  usage_unavailable: 503,
};
export const refusalCode = (reason: RefusalReason) => `code:${reason}`;

export const DEFAULT_HOURLY_CAP = 30;
export const DEFAULT_DEMO_DAILY_CAP = 40;

/** Positive integer from env, else the default (invalid or non-positive values never disable a cap). */
export function capFromEnv(raw: string | undefined, fallback: number): number {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

/** DEMO_AI_DAILY_LIMIT (shared demo sandbox cap); hourly cap per user and capability (analysis keeps its old name). */
export function usageCaps(env: (k: string) => string | undefined, capability: Capability) {
  return {
    demoDailyCap: capFromEnv(env("DEMO_AI_DAILY_LIMIT"), DEFAULT_DEMO_DAILY_CAP),
    hourlyCap: capFromEnv(env(capability === "analysis" ? "ANALYZE_RATE_LIMIT_PER_HOUR" : "AI_HOURLY_LIMIT"), DEFAULT_HOURLY_CAP),
  };
}

/** The part of a Supabase client the helper needs (the service client in Edge Functions, a mock in tests). */
export interface RpcClient {
  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string } | null }>;
}

export interface Reservation {
  /** ai_usage row; null when the job runs unmetered (test mode with no metering RPC). */
  usageId: number | null;
  reused: boolean;
  remaining: number | null;
  startedAt: number;
}

export type ReserveResult =
  | { ok: true; reservation: Reservation }
  | { ok: false; reason: RefusalReason; code: string; status: number; limit: number | null };

export interface ReserveRequest {
  capability: Capability;
  user: string;
  org: string | null;
  /** The user-visible job (submission, correction job, studio draft, guideline…); null for one-off calls. */
  ref: string | null;
  units?: number;
}

const REASONS = new Set<RefusalReason>(["demo_quota", "quota_exceeded", "rate_limited", "plan_feature_missing"]);

function refuse(reason: RefusalReason, limit: number | null = null): ReserveResult {
  return { ok: false, reason, code: refusalCode(reason), status: REFUSAL_STATUS[reason], limit };
}

export async function reserve(db: RpcClient, env: (k: string) => string | undefined, req: ReserveRequest): Promise<ReserveResult> {
  const caps = usageCaps(env, req.capability);
  const startedAt = Date.now();
  let res: { data: unknown; error: { message: string } | null };
  try {
    res = await db.rpc("ai_reserve", {
      _capability: req.capability, _user: req.user, _org: req.org, _ref: req.ref, _units: req.units ?? 1,
      _demo_daily_cap: caps.demoDailyCap, _hourly_cap: caps.hourlyCap,
    });
  } catch (e) {
    res = { data: null, error: { message: (e as Error)?.message ?? "rpc failed" } };
  }
  const out = res.data as { ok?: unknown; usage_id?: unknown; reused?: unknown; remaining?: unknown; reason?: unknown; limit?: unknown } | null;
  if (!res.error && out && out.ok === true && (typeof out.usage_id === "number" || typeof out.usage_id === "string")) {
    return { ok: true, reservation: { usageId: Number(out.usage_id), reused: out.reused === true, remaining: typeof out.remaining === "number" ? out.remaining : null, startedAt } };
  }
  if (!res.error && out && out.ok === false && REASONS.has(out.reason as RefusalReason)) {
    return refuse(out.reason as RefusalReason, typeof out.limit === "number" ? out.limit : null);
  }
  // Unreadable answer or RPC error: refuse (fail closed), except on the isolated test stack.
  console.warn(JSON.stringify({ event: "ai_reserve_failed", capability: req.capability, error: res.error?.message?.slice(0, 200) ?? "unexpected answer", test_mode: testProviderMode(env) }));
  if (testProviderMode(env)) return { ok: true, reservation: { usageId: null, reused: false, remaining: null, startedAt } };
  return refuse("usage_unavailable");
}

export interface SettleOutcome {
  status: "succeeded" | "failed";
  /** Every provider attempt of the job. Absent for jobs that made no provider call (template output). */
  ledger?: Ledger;
  /** Provider label when no AI provider answered (e.g. "template", "heuristic"). */
  provider?: string;
  /** Error class of the failure (when not already in the ledger). */
  failure?: string | null;
}

/**
 * Closes the reservation. A job that made no provider request is "released" (no allowance, no cost). Never throws:
 * a failed settlement is logged, the user's result is not lost.
 */
export async function settle(db: RpcClient, env: (k: string) => string | undefined, reservation: Reservation, outcome: SettleOutcome): Promise<void> {
  if (reservation.usageId === null) return;
  const l = outcome.ledger;
  const worked = Boolean(l && l.attempts > 0);
  const status = outcome.status === "succeeded" ? "succeeded" : worked ? "failed" : "released";
  try {
    const { error } = await db.rpc("ai_settle", {
      _usage_id: reservation.usageId,
      _status: status,
      _provider: l?.answered?.provider ?? (worked ? l?.trace.at(-1)?.provider ?? null : outcome.provider ?? null),
      _model: l?.answered?.model ?? (worked ? l?.trace.at(-1)?.model ?? null : null),
      _attempts: l?.attempts ?? 0,
      _fallback: l?.fallback ?? false,
      _failure: status === "succeeded" ? null : outcome.failure ?? l?.failure ?? null,
      _duration_ms: Date.now() - reservation.startedAt,
      _tokens: l ? l.tokens() : { input: 0, output: 0, cached: 0, thinking: 0 },
      _cost_usd: l ? l.cost(env) : 0,
      _trace: l?.trace ?? [],
    });
    if (error) throw error;
  } catch (e) {
    console.warn(JSON.stringify({ event: "ai_settle_failed", usage_id: reservation.usageId, error: String((e as Error)?.message ?? e).slice(0, 200) }));
  }
}

/**
 * Notes what a job has spent so far on its open reservation, which stays open. When nobody finishes the job, the clean-up
 * of abandoned reservations closes it with its real consumption instead of with none. Never throws.
 */
export async function noteSpending(db: SupabaseClient, env: (k: string) => string | undefined, reservation: Reservation, l: Ledger): Promise<void> {
  if (reservation.usageId === null || !l.attempts) return;
  const { error } = await db.from("ai_usage").update({
    provider: l.answered?.provider ?? null, model: l.answered?.model ?? null, attempts: l.attempts, fallback: l.fallback,
    tokens: l.tokens(), est_cost_usd: l.cost(env), trace: l.trace,
  }).eq("id", reservation.usageId).eq("status", "reserved");
  if (error) console.warn(JSON.stringify({ event: "ai_note_failed", usage_id: reservation.usageId, error: error.message.slice(0, 200) }));
}
