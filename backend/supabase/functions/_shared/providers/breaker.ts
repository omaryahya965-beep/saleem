// Per-isolate circuit breaker for provider links (provider:model). A model that keeps failing is not tried for every
// new request: after TRIP_AFTER consecutive transient failures it is skipped for a cooldown, then one request probes it
// (half-open) and a success closes it again. An exhausted quota or unusable credentials open it at once for longer.
// State lives in memory only (one Edge isolate serves many requests; a cold start begins closed).
import type { FailoverAction } from "./errors.ts";

export const TRIP_AFTER = 3;
export const TRANSIENT_COOLDOWN_MS = 60_000;
export const HARD_COOLDOWN_MS = 10 * 60_000;

interface State {
  failures: number;
  openUntil: number;
  /** The failure that opened the circuit (reported when every link is open). */
  code: string | null;
}

export class CircuitBreaker {
  private readonly states = new Map<string, State>();
  constructor(private readonly now: () => number = Date.now) {}

  private state(key: string): State {
    let s = this.states.get(key);
    if (!s) this.states.set(key, s = { failures: 0, openUntil: 0, code: null });
    return s;
  }

  /** Null when the link may be tried; otherwise the failure code that keeps it open. */
  blocked(key: string): string | null {
    const s = this.states.get(key);
    return s && s.openUntil > this.now() ? s.code ?? "circuit_open" : null;
  }

  success(key: string) {
    this.states.set(key, { failures: 0, openUntil: 0, code: null });
  }

  failure(key: string, action: FailoverAction, code: string) {
    if (action === "stop") return; // the input's fault, not the provider's
    const s = this.state(key);
    s.failures++;
    s.code = code;
    if (action === "skip_model" || action === "skip_provider") s.openUntil = this.now() + HARD_COOLDOWN_MS;
    else if (s.failures >= TRIP_AFTER) s.openUntil = this.now() + TRANSIENT_COOLDOWN_MS;
  }

  /** Non-secret snapshot for diagnostics. */
  snapshot(): Record<string, { failures: number; open: boolean; code: string | null }> {
    const out: Record<string, { failures: number; open: boolean; code: string | null }> = {};
    for (const [k, s] of this.states) out[k] = { failures: s.failures, open: s.openUntil > this.now(), code: s.code };
    return out;
  }
}

/** Shared by every chain in this isolate, so analysis, transcription, Ask, Fix and Studio learn from each other. */
export const sharedBreaker = new CircuitBreaker();
