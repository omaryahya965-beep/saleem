# Performance comparison

Three builds, measured again in one sitting on 2026-12-24: the original (`9a128d4`), the first round and the second
round. **These are local measurements with a simulated distance, not production ones.**

## Method

- Production builds of the same setup, against the isolated local stack with fresh demo data (8 analysed
  advertisements).
- Signed-in screens: a proxy adds 330 ms to every API request, about what the development computer, outside Saudi
  Arabia, measured to the database in Sydney. Real Chromium; the script points at a link for 250 ms before clicking, as a
  person does. Builds alternate; 3 sessions × 2 rounds, so n = 6. Each figure is the mean of the two medians.
- Public pages: n = 5, empty cache. Phone: 1.6 Mbit/s, 150 ms, 4× slower processor. The original is measured as the live
  site serves it today, without prerendering.
- Differences under about 50 ms are noise.
- The computer was quieter than on the first occasion, so all three builds are a little faster than in the first
  report. Compare within a table, not with older reports.

Data: [journeys](evidence/journeys.json), [vitals](evidence/vitals.json), [interactions](evidence/interactions.json).
Repeat with `scripts/perf-journeys.mjs`, `perf-vitals.mjs` and `perf-interactions.mjs`.

## Signed-in screens (ms)

| Metric | Original | Round 1 | Round 2 | Round 2 against original |
|---|---:|---:|---:|---:|
| **Owner: demo sign-in to dashboard** | 1643 | 1673 | **1350** ¹ | −18% |
| **Individual: demo sign-in to dashboard** | 2087 | 1732 | **1403** | −33% |
| Owner: advertisements, first visit | 793 | 36 | 42 | −95% |
| Owner: review queue, first visit | 1162 | 35 | 38 | −97% |
| Owner: claims, first visit | 417 | 181 | 189 | −55% |
| Owner: products, first visit | 411 | 194 | 39 | −91% |
| Owner: analytics, first visit | 430 | 427 | 202 | −53% |
| Owner: audit, first visit | 410 | 428 | 199 | −51% |
| Owner: rules, first visit | 454 | 424 | 437 | none |
| Owner: billing, first visit | 430 | 196 | 199 | −54% |
| Owner: team, first visit | 419 | 196 | 187 | −55% |
| Owner: open an advertisement | 1959 | 583 | 594 | −70% |
| Owner: refresh an advertisement | 1906 | 842 | 834 | −56% |
| Owner: refresh the dashboard | 827 | 110 | 114 | −86% |
| Individual: studio, first visit | 44 | 43 | 41 | none |
| Individual: rules, first visit | 448 | 412 | 433 | none |
| Individual: billing, first visit | 435 | 191 | 190 | −56% |
| Individual: settings, first visit | 406 | 196 | 195 | −52% |
| Individual: open an advertisement | 807 | 587 | 588 | −27% |
| Individual: refresh an advertisement | 840 | 818 | 842 | none |
| Individual: refresh the dashboard | 1174 | 125 | 133 | −89% |
| Pages already visited | 30–35 | 29–34 | 28–34 | none |

¹ Needs the new `demo-login` function. With the old one it stays near 1700 ms.

## Public pages (ms)

| Page | Measure | Original | Round 1 | Round 2 | Round 2 against original |
|---|---|---:|---:|---:|---:|
| Phone `/` | first content | 3628 | 1880 | **1408** | −61% |
| | largest paint | 3640 | 2044 | **1408** | −61% |
| | reacts to taps | 2988 | 4086 | **2792** | −7% |
| Phone `/pricing` | first content | 3092 | 1704 | **1272** | −59% |
| | largest paint | 3092 | 3540 | **1272** | −59% |
| | reacts to taps | 2792 | 3500 | **2341** | −16% |
| Phone `/login` | first content | 3048 | 1628 | **1168** | −62% |
| | largest paint | 3176 | 1628 | **1168** | −63% |
| | reacts to taps | 2806 | 3496 | **2311** | −18% |
| Desktop `/` | largest paint / reacts | 824 / 662 | 452 / 803 | **320 / 553** | −61% / −16% |
| Desktop `/pricing` | largest paint / reacts | 704 / 621 | 416 / 713 | **288 / 466** | −59% / −25% |
| Desktop `/login` | largest paint / reacts | 980 / 633 | 400 / 701 | **272 / 489** | −72% / −23% |

Layout shift: at most 0.068 → 0.045 → 0.017. Blocking time on the phone, `/`, `/pricing`, `/login`: 347, 118, 115 →
206, 151, 111 → 167, 141, 78.

## How long a click blocks the page (ms, owner)

"4×" is the usual slow-phone setting (n = 5). "16×" is a very slow device (n = 3); its values are close to those of the
first report, which was measured while the computer itself was busy.

| Click | Original 4× | Round 1 4× | Round 2 4× | Original 16× | Round 1 16× | Round 2 16× |
|---|---:|---:|---:|---:|---:|---:|
| Open the rulebook | 136 | 144 | **80** | 1240 | 1168 | **520** |
| Rulebook: category | 56 | 56 | 40 | 368 | 328 | 240 |
| Rulebook: type in the search | 24 | 24 | 16 | 160 | 152 | 120 |
| Advertisement: information tab | 88 | 96 | **24** | 584 | 584 | **184** |
| Advertisement: analysis tab | 128 | 128 | **16** | 944 | 1064 | **144** |
| Open an advertisement | 152 | 160 | **80** | 1360 | 1192 | **488** |
| Open the advertisement list | 56 | 72 | 72 | 368 | 416 | **432** ² |

## Regressions

| Regression | Size | State |
|---|---|---|
| Round 1: `/pricing` largest paint on a phone | +448 ms | gone: 1820 ms better than the original |
| Round 1: public pages react to taps later | +690 to +1098 ms | gone: 196 to 495 ms better than the original |
| Round 1: owner sign-in | +30 ms (noise) | gone: −293 ms |
| ² Both rounds: opening the advertisement list blocks longer | +16 ms at 4×, +64 ms at 16× | **remains.** The rows are already loaded, so they are drawn at once with the page. In the original they followed when the server answered: the list appears after 42 ms instead of 793 ms. |

## Database at 5,000 advertisements (ms, `EXPLAIN ANALYZE`, from round 1, unchanged)

| Metric | Original | With the migration | Change |
|---|---:|---:|---:|
| Dashboard counters | 311 | 4.0 | −99% |
| Advertisement list | 313 | 5.5 | −98% |
| Queue badge | 322 | 3.1 | −99% |

Since round 2 the counters read all 5,000 rows, not only the first 1,000. The further
pages are read up to 4 at a time, which adds one to two round trips at that size only.
