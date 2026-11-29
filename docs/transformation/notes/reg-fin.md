# REG-FIN notes: financial regulatory source verification

Scope: the 101 rules with `regulatory_source_id` in `sa:SAMA` (33, all draft), `sama-adv-rules-2023` (31: 25 advisory, 6 draft) and
`sa:CMA` (37: 20 advisory, 17 draft). Inventory read (SELECT only) from `supabase_db_saleem` and then, after the coordinator's message,
from `supabase_db_saleem_iso`. Both returned identical rows.
Output: `docs/transformation/regsrc/financial.json` (contract §6). Research only: no code, no migrations, no DB writes.

## Official documents used (all opened and read)

| Document | URL | Version / status |
|---|---|---|
| SAMA, ضوابط الإعلان عن المنتجات والخدمات المقدمة من المؤسسات المالية (SAMA Rulebook, full document) | https://rulebook.sama.gov.sa/ar/node/1715 | No. 44064343, 1444/08/13H = 2023-03-05, "الحالة: نافذ", version 1 (only version listed) |
| Same, section "الضوابط والإجراءات" (Articles 1-17) | https://rulebook.sama.gov.sa/ar/node/1727 | as above |
| Same, original scanned PDF (9 pages, image only) | https://rulebook.sama.gov.sa/sites/default/files/ar_net_file_store/SAMA_AR_1715_VER1.pdf | Art. 1-4 on PDF p.6 (printed 5), Art. 5-11 on p.7, Art. 12-17 on p.8 (read from the page images) |
| SAMA, اللائحة التنفيذية لنظام مراقبة شركات التمويل (old) | https://rulebook.sama.gov.sa/ar/node/226 | 2/م ش ت, 2013-02-24, "الحالة: غير ساري" (old Art. 86 = advertising) |
| SAMA, same regulation (current) | https://rulebook.sama.gov.sa/ar/node/10698 | 179/م ش ت, 2026/1/11 (circular 472038006, 2025-12-22), "نافذ"; Art. 90 refers to the advertising rules; Art. 86 is now about declining-balance cost allocation |
| CMA, لائحة مؤسسات السوق المالية (current, official Arabic) | https://cma.gov.sa/RulesRegulations/Regulations/Documents/the_Capital_Market_Institutions_Regulations-ar.pdf (linked from https://cma.gov.sa/RulesRegulations/Regulations/Pages/default.aspx via cma.org.sa, which redirects) | amended by Board resolution 2-3-2026, 1447/07/18H = 2026-01-07. Art. 32-33(e) on PDF p.40, 33(f)-(g) and 34 on p.41, 35 on p.42, Annex 5-1 on p.54-58 |
| CMA, same (superseded file still online) | https://cma.gov.sa/RulesRegulations/Regulations/Documents/the_Capital_Market_Institutions_Regulations_ar.pdf | amended by 1-94-2025, 2025-09-01 (old) |
| CMA, English translation (cross-check only) | https://cma.gov.sa/en/RulesRegulations/Regulations/Documents/the_Capital_Market_Institutions_Regulations_en.pdf | 2025-09-01 version |

## Findings

- **sa:SAMA URL** (`www.sama.gov.sa/…/Rules_for_Advertising_…-AR.pdf`): HTTP 200 text/html, a SAMA WAF error page with a request
  ID (curl and WebFetch alike). Classified `bot_blocked`, not broken. I did not try to get around the WAF. Replaced with the SAMA Rulebook.
- **sama-adv-rules-2023 URL** (`rulebook.sama.gov.sa/ar/node/1715`): redirects once to the slug URL, then 200. It is the correct
  document and is in force. Refined to the articles section node/1727.
- **sa:CMA URL**: works, but it serves the **superseded** 2025-09-01 file. CMA's own regulations page links the 2026-01-07 version
  (`…Regulations-ar.pdf`, hyphen). Art. 32-35 and Annex 5-1 are textually identical except a **new Art. 33(g)**: a robo-advisor
  must show its portfolio performance record since inception and comply with Annex 5-1. No rule covers it (coverage gap).
  Page numbers shifted, so the pages recorded are those of the current file.
- **Annex 5-1 applicability**: items 6-12 apply only to prepared ads promoting a specific security or securities service (heading
  "ثانياً"); items 13-19 only to prepared ads for specific securities (heading "ثالثاً"), each with its own trigger. Art. 32 excludes ads
  exempted under the Securities Business Regulations. The CMA rules do not show these conditions in their text, so it is noted per rule.
- **Additional citation `sama-fc-impl-art86`** (SAMA-ADV-03-1, 03-8, 05-1): outdated. The 2013 regulation is "غير ساري"; the current one
  moves advertising to Art. 90 (a reference to the SAMA advertising rules).
- **Duplicates**: the 33 `SA-BANK-*` rules (sa:SAMA, all draft) and 12 `SA-CMA-*` drafts duplicate SAMA-ADV/CMA-CMI rules
  (`possible_duplicate_of` set). SA-BANK-022 is filed under sama-adv-rules-2023 (advisory), not sa:SAMA, and has no SAMA-ADV twin.
- Every one of the 101 rules maps to an article or paragraph I actually read. No article-number mismatch was found.

## Advisory assessment (45 rules)

`advisory_eligible` = verified official text AND a criterion that can be judged from the ad content alone, without external records
(consent, licences, IP rights, targeting or recipient data, legality, approvals).

- Flag (should not be advisory as written), 9 rules: SA-BANK-022 (lawfulness of product), SAMA-ADV-05-2 (IP), SAMA-ADV-05-8 (currency
  image: depends on a no-objection letter), SAMA-ADV-09 (written consent), SAMA-ADV-10 (sending to under-18s is a targeting duty),
  SAMA-ADV-13 (the article does not require a licence number in the ad), CMA-CMI-35-RETAIL (omits the suitability exception; depends on
  recipient), SA-CMA-008 (direct-communication duty, not prepared ads), SA-CMA-015 (falsity needs external facts).
- Keep with notes, 36 rules. Wording to legal review: SAMA-ADV-03-5 and 03-8 add "matches approved data", which the text does not
  contain. SAMA-ADV-05-3 reverses the 3-9/5-3 relationship. Low confidence: SA-CMA-004 (open-ended "sufficient information").

## Recurring problems

- An official PDF link can be "200 OK" and still be outdated (CMA). Check the version on the cover against the authority's listing page.
- sama.gov.sa blocks automated clients. rulebook.sama.gov.sa is reachable and states the status ("نافذ" / "غير ساري") and version.
- The CMA Arabic PDF needs `pdftotext -enc UTF-8`; the default Latin-1 output drops all Arabic.
- Rule descriptions sometimes add conditions ("matches approved data") or drop qualifiers ("Hijri", "إن وجدت", exceptions).

## Commits

- `31eff11` sama-adv-rules-2023 (31 rules)
- `4f11f68` sa:SAMA (33 rules)
- final: sa:CMA (37 rules), so all 101 are done (`git log -- docs/transformation/regsrc/financial.json`)

Totals: 101 rules. Every rule is `direct_article_verified` (article text read in the current official document). Action: 86
corrected, 15 flagged. Advisory: 36 eligible / 9 flagged out of 45. Link status: CMA 37 `ok` but outdated file; sa:SAMA 33
`bot_blocked`; sama-adv-rules-2023 31 `redirect` (to the same page).
