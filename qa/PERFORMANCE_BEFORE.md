# Performance before

How it was measured is in [PERFORMANCE_COMPARISON](PERFORMANCE_COMPARISON.md). These are the figures of the first
measurement; the comparison holds a second one, taken together with both newer builds. All times in milliseconds.

## Signed-in screens (released code, production build, +330 ms per API round trip)

| Step | Median | Requests in sequence |
|---|---|---|
| Owner: demo login to dashboard data | 1770 | 4 |
| Owner: advertisements, first visit | 856 | 2 |
| Owner: review queue, first visit | 1224 | 3 |
| Owner: open an advertisement | 2092 | 6 |
| Owner: refresh an advertisement | 2091 | 6 |
| Owner: refresh the dashboard | 957 | 2 |
| Individual: demo login to dashboard data | 2248 | 6 |
| Individual: refresh the dashboard | 1259 | 4 |
| Other pages, first visit | 427–526 | 1 |
| Any page already visited | 56–76 | 0 |

## Public pages (as visitors get them today: empty shell), first visit

| Page | Phone FCP / LCP | Desktop FCP / LCP |
|---|---|---|
| `/` | 3512 / 3524 | 812 / 820 |
| `/pricing` | 3144 / 3144 | 732 / 732 |
| `/login` | 3096 / 3212 | 728 / 1000 |

## Database, organisation with 5,000 advertisements

| Query | Time |
|---|---|
| Dashboard counters | 311 |
| Advertisement list | 313 |
| Queue badge | 322 |
| Dashboard overview | 14.6 |
| Notifications | 0.04 |

## Main bottlenecks

1. Requests waiting for each other, at about 350 ms each (measured from the development computer, outside Saudi Arabia).
2. Public pages without content in the HTML, because the prerender step fails silently on Vercel.
3. A read policy that ran a function for every row.
4. Nothing kept over a refresh, and nothing started before a page's code had arrived.
