# Performance after

State after the second round. All numbers, with both earlier builds beside them, are in
[PERFORMANCE_COMPARISON](PERFORMANCE_COMPARISON.md). This page compares them with the targets.

| Target | Result | State |
|---|---|---|
| First useful dashboard data under 1.5 s | Demo sign-in 1.35 s (owner), 1.40 s (individual) at +330 ms per request | **met** (the owner needs the new `demo-login`) |
| LCP under 2.0 s | Phone 1.2–1.4 s, desktop 0.3 s | **met** (was missed on two pages) |
| CLS under 0.1 | at most 0.017 | met |
| INP under 200 ms | Heaviest clicks 16–80 ms at 4× slower; up to 520 ms at 16× slower | met on a slow phone, missed on a very slow device |
| Public pages react to taps no later than originally | Phone 2.3–2.8 s, was 2.8–3.0 s | **met** (was missed) |
| Warm navigation under 200 ms | 28–34 ms | met |
| Warm dashboard under 300 ms | 28–33 ms; after a refresh 114–133 ms | met |
| Feedback under 100 ms | Pages already loaded switch in 30–40 ms; on slow ones a progress line appears after about 170 ms | **partly** |
| Light API under 300 ms | The server needs a few ms; the distance adds an estimated 200–350 ms | **not fixable in code**, see [REGION_STRATEGY](REGION_STRATEGY.md) |
| No console errors | 0 in the final suites | met |

## Where the time goes now

- **Sign-in:** four steps for the owner and three for the individual still depend on each other (one-time token, its
  verification, the first data). Fewer steps would mean giving up the one-time token, which I did not do.
- **Opening an advertisement:** one request, so about 590 ms at the simulated distance.
- **Everything not loaded ahead** costs exactly one request. Only a nearer database makes that shorter.
