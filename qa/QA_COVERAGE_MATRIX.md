# Coverage matrix

All tests ran on a production build against the isolated local stack (`saleem_iso`) with the deterministic AI provider.
Numbers in the first column refer to [FEATURE_INVENTORY](FEATURE_INVENTORY.md). "Loaded" means that the page opened
without console errors and with real content, not that every action on it was exercised.

| Feature | Real browser | Automated tests | State |
|---|---|---|---|
| 1–6 public pages | loaded, 13 widths, ar/en, 3 engines | e2e `public`, smoke | tested |
| 3 pricing and its buttons | 9 paths | e2e `pricing` | tested |
| 7 sign-in | wrong password, empty form | unit, e2e | tested |
| 8 password reset | forms loaded | – | **partly**: the email itself was not sent |
| 9 demo accounts | 10/10 enter and switch; 5 at once | unit, e2e | tested |
| 10–13 dashboards, workspaces | all roles, switching, refresh | unit, e2e, pgTAP | tested |
| 14 notifications | new one refreshes the open page | unit | tested |
| 15 new check | text, image, PDF, video | backend, e2e | tested, local provider |
| 16–19 advertisements | list, open, edit, deep links, unknown and foreign ids | unit, e2e | tested |
| 20–22 log, verify, share | created, opened, decided | backend | tested |
| 23–25 review workflow | assign, decide, escalate, conditions | backend, pgTAP, e2e | main paths tested; not every combination of preset and role in the browser |
| 26–29 libraries, company rules | loaded, create, double submit | backend, pgTAP | tested |
| 30 studio | full walkthrough | backend | tested, local provider |
| 31 ask | loaded | backend | **partly**: no answer from a real model |
| 32–36 management | loaded, settings switch | backend, pgTAP | tested |
| 37 partners | full walkthrough and isolation | backend, pgTAP | tested |
| 38 API and webhooks | cards loaded | backend | **partly**: nothing delivered to an outside address |
| 39 billing, settings, archive | loaded, simulated checkout | unit, backend, pgTAP | tested; no real payment exists |
| 40 platform admin | 4 pages loaded; a normal owner is refused | backend | **partly**: rule publishing not driven in the browser |

## Not tested

- Real AI providers: cost money, and the brief forbids provider changes and extra cost.
- Emails and outside webhooks: externally visible.
- The new frontend on Vercel: needs your deployment ([POST_DEPLOYMENT_TESTS](POST_DEPLOYMENT_TESTS.md)).
- Physical phones and Safari on Apple devices: Playwright WebKit was used instead.
- Load from many simultaneous real users.
