# Regulatory source link check

Generated 2026-11-29T16:22:15.108Z. Inputs: docs/transformation/regsrc/general.json, docs/transformation/regsrc/financial.json, DB export (published rulebook rules + regulatory_sources, isolated stack). Read-only; no data was changed.

Unique URLs: **38** (rules referencing them: 266).

| Link status | URLs |
|---|---|
| ok | 23 |
| tls_error | 5 |
| generic_homepage | 3 |
| redirect | 3 |
| timeout | 2 |
| bot_blocked | 1 |
| forbidden_403 | 1 |

Redirected (any hop): 4. Generic homepages: 3. Soft 404: 0. Bot-blocked: 1.

| URL | Status | HTTP | Final URL | Content type | Title | Rules |
|---|---|---|---|---|---|---|
| https://sdaia.gov.sa/ | generic_homepage | 200 | https://sdaia.gov.sa/ar/default.aspx | text/html | سدايا \| الهيئة السعودية للبيانات والذكاء الاصطناعي | AI-01, source:sdaia-deepfakes |
| https://sdaia.gov.sa/en/MediaCenter/KnowledgeCenter/ResearchLibrary/AIPrinciplesMedia.pdf | ok | 200 |  | application/pdf |  | AI-01 |
| https://gmedia.gov.sa/ar | generic_homepage | 200 |  | text/html | الهيئة العامة لتنظيم الإعلام | CNT-01, CNT-02, CNT-03, CNT-04, CNT-05, CNT-06 |
| https://gmedia.gov.sa/media/gmedia-portal/Gamr_Assets/%D9%86%D8%B8%D8%A7%D9%85-%D8%A7%D9%84%D8%A7%D9%95%D8%B9%D9%84%D8%A7%D9%85-%D8%A7%D9%84%D9%85%D8%B1%D9%8A%D9%94%D9%8A-%D9%88%D8%A7%D9%84%D9%85%D8%B3%D9%85%D9%88%D8%B9.pdf | ok | 200 |  | application/pdf |  | CNT-03, CNT-05, CNT-06, SA-MEDIA-003, SA-MEDIA-004, SA-MEDIA-005 |
| https://mc.gov.sa/DOC/ECV.pdf | tls_error | UNABLE_TO_VERIFY_LEAF_SIGNATURE unable to verify the first certificate |  |  |  | COM-01, SA-GEN-001, SA-GEN-008, source:sa:ECG |
| https://gmedia.gov.sa/ar/services/licensing-for-providing-advertising-content-through-social-media-platforms-trusted | ok | 200 |  | text/html | ترخيص تقديم المحتوى الإعلاني عبر منصات التواصل الاجتماعي (موثوق) - الهيئة العامة لتنظيم الإعلام \| الهيئة العامة لتنظيم الإعلام | MAW-01, MAW-02, MAW-03, MAW-04, SA-MEDIA-001, SA-MEDIA-002 … (+2) |
| https://istitlaa.scbc.gov.sa/ar/Media/GCAM/AdvertisingContent/Pages/default.aspx | ok | 200 |  | text/html | مشروع المعايير والضوابط والشروط والإجراءات اللازمة لمنح ترخيص تقديم المحتوى الإعلاني من قبل الأفراد عبر منصات التواصل الاجتماعي | MAW-01, MAW-03 |
| https://gmedia.gov.sa/ar/news/mawthoq-gmedia | ok | 200 |  | text/html | الهيئة العامة للإعلام المرئي والمسموع تطور ترخيص موثوق \| الهيئة العامة لتنظيم الإعلام | MAW-04, SA-MEDIA-002 |
| https://mc.gov.sa/ar/mediacenter/News/Pages/21-09-25-01.aspx | tls_error | UNABLE_TO_VERIFY_LEAF_SIGNATURE unable to verify the first certificate |  |  |  | SA-COMP-001, SA-COMP-002, SA-COMP-003, SA-COMP-004, SA-COMP-005, SA-COMP-006 … (+7) |
| https://www.sfda.gov.sa/sites/default/files/2026-11/SFDA-Cosmatic5.pdf | ok | 200 |  | application/pdf |  | SA-COS-001, SA-COS-002, SA-COS-003, SA-COS-004, SA-COS-005, SA-COS-006 … (+7) |
| https://www.sfda.gov.sa/ar/regulations/19180 | ok | 200 |  | text/html | متطلبات الحصول على موافقة الهيئة العامة للغذاء والدواء على الدعاية والإعلان وإقامة حملات توعوية أو خيرية للأجهزة والمستلزمات الطبية (MDS-REQ 8) \| الهيئة العامة للغذاء والدواء | SA-DEV-001, SA-DEV-003, SA-DEV-004, SA-DEV-005, source:sa:DEV |
| https://www.sfda.gov.sa/sites/default/files/2026-07/MDS-REQ%208_Ar_V4.pdf | ok | 200 |  | application/pdf |  | SA-DEV-001, SA-DEV-003, SA-DEV-004, SA-DEV-005 |
| https://www.sfda.gov.sa/ar/news/19412 | ok | 200 |  | text/html | الغذاء والدواء ترصد ادعاءات مضللة في إعلان لجهاز طبي وتتخذ الإجراءات النظامية \| الهيئة العامة للغذاء والدواء | SA-DEV-002, source:sa:DEVN |
| https://www.sfda.gov.sa/sites/default/files/2026-11/DREG612026.pdf | ok | 200 |  | application/pdf |  | SA-DRUG-001, SA-DRUG-002, SA-DRUG-003, SA-DRUG-004, SA-DRUG-005, SA-DRUG-006 … (+10) |
| https://www.sfda.gov.sa/sites/default/files/2024-03/FOODFEEDPISTCIDE.pdf | ok | 200 |  | application/pdf |  | SA-FOOD-001, SA-FOOD-002, SA-FOOD-003, SA-FOOD-004, SA-FOOD-005, SA-FOOD-006 … (+19) |
| https://laws.boe.gov.sa/BoeLaws/Laws/LawDetails/360de590-0286-4fa5-a243-aa9100c31979/1 | timeout | timeout |  |  |  | SA-GEN-002, SA-GEN-003, SA-GEN-004, SA-GEN-005, SA-GEN-006, SA-GEN-007 … (+1) |
| https://misa.gov.sa/app/uploads/2025/07/E-Commerce-Law.pdf | ok | 200 |  | application/pdf |  | SA-GEN-002, SA-GEN-003, SA-GEN-004, SA-GEN-005, SA-GEN-006, SA-GEN-007 |
| https://mc.gov.sa/ar/mediacenter/News/Pages/06-02-21-01.aspx | tls_error | UNABLE_TO_VERIFY_LEAF_SIGNATURE unable to verify the first certificate |  |  |  | SA-GEN-008 |
| https://pep.gov.sa/ar/node/666 | ok | 200 |  | text/html | وزارة الحج والعمرة تحذر من محاولة الحج بلا تصريح \| PEP | SA-HAJ-001, SA-HAJ-002, SA-HAJ-003, SA-HAJ-004, source:sa:HAJ |
| https://www.uqn.gov.sa/decisions-and-regulations/4001816 | ok | 200 |  | text/html | لائحة مرفق الضيافة السياحي \| جريدة أم القرى | SA-HOT-001, SA-HOT-002, source:sa:HOT |
| https://laws.boe.gov.sa/BoeLaws/Laws/LawDetails/ed5fdbc0-c183-4a8a-a8b7-a9ed004b5900/1 | timeout | timeout |  |  |  | SA-MEDIA-003, SA-MEDIA-004, SA-MEDIA-005, source:sa:MED |
| https://dgp.sdaia.gov.sa/wps/portal/pdp/knowledgecenter/details/PDPL2 | ok | 200 |  | text/html | Details | SA-PD-001, SA-PD-002, SA-PD-003, SA-PD-004, SA-PD-005, SA-PD-006 … (+1) |
| https://www.uqn.gov.sa/decisions-and-regulations/authorities/4000857 | ok | 200 |  | text/html | اللائحة التنظيمية للتسويق والإعلانات العقارية \| جريدة أم القرى | SA-RE-001, SA-RE-002, SA-RE-003, SA-RE-004, SA-RE-005, SA-RE-006 … (+14) |
| https://mc.gov.sa/ar/mediacenter/News/Pages/14-09-23-01.aspx | tls_error | UNABLE_TO_VERIFY_LEAF_SIGNATURE unable to verify the first certificate |  |  |  | SA-SALE-001, SA-SALE-002, SA-SALE-003, SA-SALE-004, SA-SALE-005, source:sa:DIS |
| https://www.uqn.gov.sa/decisions-and-regulations/4001822 | ok | 200 |  | text/html | لائحة خدمات السفر والسياحة \| جريدة أم القرى | SA-TR-001, SA-TR-002, SA-TR-003, source:sa:TR |
| https://www.uqn.gov.sa/decisions-and-regulations/rules-and-regulations/4001839 | ok | 200 |  | text/html | جدول وقواعد المخالفات والعقوبات للأنشطة السياحية \| جريدة أم القرى | SA-TR-004, SA-TR-005, source:sa:TRP |
| https://saleem.app/ | generic_homepage | 200 |  | text/html | Saleem App | SYS-CLAIMS, SYS-DISCLAIMERS, SYS-INJECTION |
| https://cma.gov.sa/RulesRegulations/Regulations/Documents/the_Capital_Market_Institutions_Regulations_ar.pdf | ok | 200 |  | application/pdf |  | CMA-CMI-33-APPROVAL, CMA-CMI-33-BENEFIT, CMA-CMI-33-FAIR, CMA-CMI-35-RETAIL, CMA-CMI-A51-PAST, CMA-CMI-A51-RISK … (+32) |
| https://cma.gov.sa/RulesRegulations/Regulations/Documents/the_Capital_Market_Institutions_Regulations-ar.pdf | ok | 200 |  | application/pdf |  | CMA-CMI-33-APPROVAL, CMA-CMI-33-BENEFIT, CMA-CMI-33-FAIR, CMA-CMI-35-RETAIL, CMA-CMI-A51-PAST, CMA-CMI-A51-RISK … (+31) |
| https://www.sama.gov.sa/ar-sa/LawsRegulations/ConsumerProtectionRules/Rules_for_Advertising_Products_and_Services_Provided_by_Financial_Institutions-AR.pdf | bot_blocked | 200 |  | text/html | البنك المركزي السعودي \| Saudi Central Bank | SA-BANK-001, SA-BANK-002, SA-BANK-003, SA-BANK-004, SA-BANK-005, SA-BANK-006 … (+28) |
| https://rulebook.sama.gov.sa/ar/node/1727 | redirect | 200 | https://rulebook.sama.gov.sa/ar/%D8%A7%D9%84%D8%B6%D9%88%D8%A7%D8%A8%D8%B7-%D9%88%D8%A7%D9%84%D8%A5%D8%AC%D8%B1%D8%A7%D8%A1%D8%A7%D8%AA | text/html | الضوابط والإجراءات \| SAMA Rulebook | SA-BANK-001, SA-BANK-002, SA-BANK-003, SA-BANK-004, SA-BANK-005, SA-BANK-006 … (+58) |
| https://rulebook.sama.gov.sa/ar/node/1715 | redirect | 200 | https://rulebook.sama.gov.sa/ar/%D8%B6%D9%88%D8%A7%D8%A8%D8%B7-%D8%A7%D9%84%D8%A5%D8%B9%D9%84%D8%A7%D9%86-%D8%B9%D9%86-%D8%A7%D9%84%D9%85%D9%86%D8%AA%D8%AC%D8%A7%D8%AA-%D9%88%D8%A7%D9%84%D8%AE%D8%AF%D9%85%D8%A7%D8%AA-%D8%A7%D9%84%D9%85%D9%82%D8%AF%D9%85%D8%A9-%D9%85%D9%86-%D8%A7%D9%84%D9%85%D8%A4%D8%B3%D8%B3%D8%A7%D8%AA-%D8%A7%D9%84%D9%85%D8%A7%D9%84%D9%8A%D8%A9 | text/html | ضوابط الإعلان عن المنتجات والخدمات المقدمة من المؤسسات المالية \| SAMA Rulebook | SA-BANK-022, SAMA-ADV-01, SAMA-ADV-02, SAMA-ADV-03-1, SAMA-ADV-03-2, SAMA-ADV-03-3 … (+26) |
| https://rulebook.sama.gov.sa/en/node/10258/revisions/121206/view | forbidden_403 | 403 |  | text/html | Access denied \| SAMA Rulebook | source:sama-adv-circular-2023 |
| https://rulebook.sama.gov.sa/en/node/332 | redirect | 200 | https://rulebook.sama.gov.sa/en/article-86 | text/html | Article 86 \| SAMA Rulebook | source:sama-fc-impl-art86 |
| https://cma.gov.sa/en/RulesRegulations/Regulations/Documents/the_Capital_Market_Institutions_Regulations-en.pdf | ok | 200 |  | application/pdf |  | source:cma-cmi-regs |
| https://rulebook.sama.gov.sa/en/entiresection/582 | ok | 200 |  | text/html | Entire Section \| SAMA Rulebook | source:ia-market-conduct |
| https://www.sama.gov.sa/ar-sa/Currency/SRS/Documents/Guidelines.pdf | ok | 200 |  | application/pdf |  | source:sama-riyal-symbol |
| https://mc.gov.sa/ar/mediacenter/News/Pages/28-09-22-01.aspx | tls_error | UNABLE_TO_VERIFY_LEAF_SIGNATURE unable to verify the first certificate |  |  |  | source:mc-ecommerce-law |

A working link is not proof of relevance: relevance is judged per rule in the regsrc inventory.
