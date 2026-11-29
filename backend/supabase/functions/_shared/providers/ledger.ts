// Provider consumption of one user-visible job (an analysis with its transcription and batches, an Ask answer…):
// every attempt, successful or not, with its tokens, so metering (ai_settle) and analysis_runs record real cost even
// when a provider failed and another answered. Serialisable, so a resumed analysis keeps counting.
import type { TokenUsage } from "../types.ts";
import { audioCost, priceEnvName, textCost } from "../pipeline/cost.ts";
import type { ProviderName, TraceEntry } from "./types.ts";

interface ModelTokens extends TokenUsage {
  model: string;
  audio: boolean;
}

export interface LedgerSnapshot {
  attempts: number;
  trace: TraceEntry[];
  fallback: boolean;
  tokens: ModelTokens[];
  audioSeconds: Record<string, number>;
  answered: { provider: ProviderName | "test"; model: string } | null;
  failure: string | null;
}

const empty = (): LedgerSnapshot => ({ attempts: 0, trace: [], fallback: false, tokens: [], audioSeconds: {}, answered: null, failure: null });

export class Ledger {
  private s: LedgerSnapshot;
  constructor(snapshot?: Partial<LedgerSnapshot> | null) {
    this.s = { ...empty(), ...(snapshot ?? {}) };
  }

  /** Continues a stored ledger (a resumed job): earlier attempts are kept, later ones are added. */
  restore(snapshot: Partial<LedgerSnapshot> | null | undefined) {
    if (snapshot && this.s.attempts === 0 && !this.s.trace.length) this.s = { ...empty(), ...snapshot };
  }

  /** One provider request (a failed attempt still counts its tokens when the provider returned usage). */
  record(entry: TraceEntry, usage?: TokenUsage | null, opts: { audio?: boolean } = {}) {
    this.s.attempts++;
    this.s.trace.push(entry);
    if (entry.ok) this.s.answered = { provider: entry.provider, model: entry.model };
    else this.s.failure = entry.failure;
    if (usage && (usage.input_tokens || usage.output_tokens)) {
      const audio = Boolean(opts.audio);
      let row = this.s.tokens.find((t) => t.model === entry.model && t.audio === audio);
      if (!row) this.s.tokens.push(row = { model: entry.model, audio, input_tokens: 0, output_tokens: 0, cached_input_tokens: 0, thinking_tokens: 0 });
      row.input_tokens += usage.input_tokens;
      row.output_tokens += usage.output_tokens;
      row.cached_input_tokens = (row.cached_input_tokens ?? 0) + (usage.cached_input_tokens ?? 0);
      row.thinking_tokens = (row.thinking_tokens ?? 0) + (usage.thinking_tokens ?? 0);
    }
  }

  /** A skipped link (open circuit, missing capability): traced, not an attempt. */
  skip(entry: TraceEntry) {
    this.s.trace.push(entry);
  }

  markFallback() {
    this.s.fallback = true;
  }

  /** Per-minute billed transcription (OpenAI Whisper). */
  addAudioSeconds(model: string, seconds: number) {
    this.s.audioSeconds[model] = (this.s.audioSeconds[model] ?? 0) + Math.max(0, seconds);
  }

  get attempts() { return this.s.attempts; }
  get trace() { return this.s.trace; }
  get fallback() { return this.s.fallback; }
  get answered() { return this.s.answered; }
  get failure() { return this.s.failure; }

  /** C1 `_tokens`: {input, output, cached, thinking} over every model. */
  tokens(): { input: number; output: number; cached: number; thinking: number } {
    return this.s.tokens.reduce(
      (a, t) => ({ input: a.input + t.input_tokens, output: a.output + t.output_tokens, cached: a.cached + (t.cached_input_tokens ?? 0), thinking: a.thinking + (t.thinking_tokens ?? 0) }),
      { input: 0, output: 0, cached: 0, thinking: 0 },
    );
  }

  /** Tokens of one stage's models (the analysis run stores LLM usage separately from transcription). */
  usageOf(filter: { audio: boolean }): TokenUsage {
    const rows = this.s.tokens.filter((t) => t.audio === filter.audio);
    return {
      input_tokens: rows.reduce((n, t) => n + t.input_tokens, 0),
      output_tokens: rows.reduce((n, t) => n + t.output_tokens, 0),
      cached_input_tokens: rows.reduce((n, t) => n + (t.cached_input_tokens ?? 0), 0),
      thinking_tokens: rows.reduce((n, t) => n + (t.thinking_tokens ?? 0), 0),
    };
  }

  /** USD over every model, or null when any model with recorded usage has no verified price (never $0). */
  cost(env: (k: string) => string | undefined, at = new Date()): number | null {
    let total = 0;
    for (const t of this.s.tokens) {
      const c = textCost(t.model, t, env(priceEnvName(t.model)), at, { audio: t.audio });
      if (c === null) return null;
      total += c;
    }
    for (const [model, seconds] of Object.entries(this.s.audioSeconds)) {
      const c = audioCost(model, seconds);
      if (c === null) return null;
      total += c;
    }
    return Number(total.toFixed(6));
  }

  toJSON(): LedgerSnapshot {
    return this.s;
  }
}
