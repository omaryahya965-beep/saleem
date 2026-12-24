# Bugs found

25 confirmed, 25 fixed: 18 in the first round, 7 in the second. "Old" means that the bug is in the released code. Details of each fix:
[FIXES_IMPLEMENTED](FIXES_IMPLEMENTED.md).

| # | Severity | Bug | How it was confirmed |
|---|---|---|---|
| 1 | High | Production public pages are not prerendered: visitors get an empty shell until the scripts run. Chromium is missing in Vercel's build. | Live HTML is 1.3–1.6 KB; reproduced in `amazonlinux:2023` |
| 2 | High | Visitors entering the same demo role at the same moment cancel each other's sign-in | 5 at once: 1 got in |
| 3 | High | Saving one switch in organisation settings overwrites what another admin saved in the meantime | Browser test fails on the old build |
| 4 | High | Losing the connection and opening a page not loaded yet replaces the whole app with the browser's error page | Browser test |
| 5 | Medium | Counters, queue badge and lists stay 30–60 s behind after an action | Browser test |
| 6 | Medium | An open "edit" form keeps old values after the page refreshes, and saving reverts a colleague's edit | Browser test fails without the fix |
| 7 | Medium | An unknown or foreign check id is polled for ever (a refused request every 1.8 s) | Network log |
| 8 | Medium | No feedback when a page is slow to open; the documented pending state never appeared | Recording |
| 9 | Medium | `/checks/<id>` is blank while the report code downloads | Recording |
| 10 | Medium | `npm audit` step in CI would fail on a `ws` advisory | `npm audit --omit=dev` |
| 11 | Medium | PDF upload is refused on every local setup (production is not affected) | Upload |
| 12 | Medium | Building from a lowercase Windows drive (`c:\`) gives a blank app with two copies of React | Build from both |
| 13 | Medium | 92 KB of signed-in code competes with the first screen of public pages | Network log |
| 14 | Low | Text contrast below 4.5:1 in several places | axe |
| 15 | Low | Two touch targets under 24 px | Layout sweep |
| 16 | Low | A progress bar has no name | axe |
| 17 | Low | Scrollable areas cannot be reached by keyboard | axe |
| 18 | Low | Several new notifications in one poll each refresh every list (introduced in this work, found in review) | Code review |

Two problems introduced during this work were found by the independent review and by re-measuring, and removed: the
review queue (which quotes findings) was saved in the tab's storage, and repeated prefetching of a failing endpoint.

## Second round

| # | Severity | Bug | How it was confirmed |
|---|---|---|---|
| 19 | High | Counters stop at 1,000 advertisements, the review queue at 200, and the audit export at 1,000 rows, without saying so (old) | Unit test with 1,001–6,500 rows |
| 20 | Medium | English visitors see the Arabic snapshot of a prerendered page until the app has loaded | Browser, script held back |
| 21 | Medium | Answering a finding on an uploaded clip loads the clip again from the start (old) | New signed address after every refresh; unit test |
| 22 | Medium | Downloading an uploaded clip saves its text instead when the clip's address is missing (old) | Code review |
| 23 | Medium | Running the prerender step twice writes the home page into every page | Reproduced |
| 24 | Low | Supabase's own sign-in limit was shown as an unknown error | Code review and documentation |
| 25 | Low | The home page's snapshot could show a later step of the moving example than the app does | Screenshots |

The independent review of the second round also found mistakes made during that round. They were fixed before this
report and never reached a commit: a failed download of the messages file or of the signed-in frame replaced the whole
page, and going back to the rulebook lost the reading position. All three were tested in a browser afterwards.
