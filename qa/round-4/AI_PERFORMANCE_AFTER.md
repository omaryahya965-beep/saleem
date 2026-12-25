# Performance after Round 4 (branch, not released)

Simulated AI answer times and network, real application code, same conditions as [before](AI_PERFORMANCE_BEFORE.md).

## The whole journey

| Clip | «Start» to visible report | until the analysis starts | AI answers |
|---|---|---|---|
| 15 s, 720p | **16.2 s** | 2.5 s | 11.6 s |
| 30 s, 1080p | **23.2 s** (another run: 22.7 s) | 3.9 s | 16.6 s |
| 30 s, 1080p, at 3 Mbit/s | **38.0 s** | 6.5 s | 16.6 s |

At 3 Mbit/s the analysis is finished after 25 s; the report waits for the original file, which is stored at 36 s.

## The server part (function beside the database)

| Advertisement | Total (two runs) | AI answers | Everything else |
|---|---|---|---|
| Text | 6.6 / 6.6 s | 6.2 s | 0.4 s |
| Image | 6.8 / 6.8 s | 6.4 s | 0.4 s |
| Video 15 s | 12.6 / 12.5 s | 12.0 s | 0.5 s |
| Video 30 s | 17.6 / 17.7 s | 17.1 s | 0.5 s |
| Video 60 s | 23.8 / 23.9 s | 23.2 s | 0.6 s |

If the function ever runs far from the database again (250 ms): text 11.1, image 11.3, 15 s clip 17.2, 30 s clip 22.3 s.

**The practical limit is reached for SALEEM's own part.** What remains is the providers' answer time.
