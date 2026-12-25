# Analysis benchmark

Measures the complete advertisement check with the real application code. Except for `run-real.mjs`, the AI provider and the
network are **simulated** (`mock-ai.mjs`, `proxy.mjs`): no paid call is made, and those figures say nothing about how fast or
how accurate a real model is. Media is synthetic (drawn and recorded in Chromium, the repo's synthetic voice).

Runs only on the isolated stack; the scripts refuse any other address.

```bash
ISO_TEST_PROVIDER=1 node scripts/isolated-stack.mjs start
DEMO_ANALYZE=1 node scripts/isolated-stack.mjs run -- npx tsx backend/scripts/demo-seed.ts
node backend/bench/make-fixtures.mjs                      # synthetic clips, once (.iso/bench/fixtures)
```

| Script | Question it answers |
|---|---|
| `run-server.mjs` | How long does the function take per kind of advertisement, near the database (`--rtt=5`) and far from it (`250`)? Round trips, provider calls, tokens, cost, findings, coverage. |
| `run-browser.mjs` | How long from «start» to the visible report, on a production build and a simulated connection? |
| `run-real.mjs` | **Paid.** Same function code with the real Gemini model: time, cost, findings and transcript of 12 synthetic ads with known answers. |
| `run-reliability.mjs` | Double start, cancellation, late or missing original, reused recording, overloaded or hanging provider, lost worker. |

```bash
node scripts/isolated-stack.mjs run -- node backend/bench/run-server.mjs --label=after --rtt=5 --repeat=3 --out=.iso/bench/results/after.json
node scripts/isolated-stack.mjs run -- node backend/bench/run-reliability.mjs --cases=double,cancel
```

Compare two versions with `--functions=<dir>` (a second worktree) and `--dist=<vite build>`; give each process its own
`--port`. Run **at most two at a time** on one computer: with five, requests stalled for tens of seconds and the results
were worthless. `--env=ANALYSIS_PROFILE:compact` measures the optional compact answer format.

## Real AI (paid)

```bash
node backend/bench/make-real-media.mjs            # speech and clips, once (about $0.01)
node scripts/isolated-stack.mjs run -- node backend/bench/run-real.mjs --label=after --repeat=2
node backend/bench/score-real.mjs before after    # compares recorded runs
node backend/bench/real-ai.mjs                    # what has been spent
```

Every request passes `real-ai.mjs`: it is refused when its worst case would pass the limit of **$5 for all runs together**
(`.iso/bench/real/ledger.jsonl`). The key is read from the git-ignored `backend/supabase/functions/.env`. A free-tier key
allows 20 requests a day for the main model; after that the fallback model answers, and two versions can only be compared when
they run at the same time. Ask the owner before any run.

## Where the simulated answer times come from

`mock-ai.mjs` is fitted to real calls recorded on 2026-11-29 (see `qa/round-4/AI_PERFORMANCE_BEFORE.md`): a fixed part,
a part per picture and per 1,000 input tokens, and a part per output token. Real calls vary far more than the simulation.
