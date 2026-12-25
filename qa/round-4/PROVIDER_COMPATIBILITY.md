# AI providers: what changes in 2027

Read in the official documentation on 2026-12-25 (aistudio.google.com/docs: pricing, deprecations; developers.openai.com/api/docs:
deprecations, pricing, speech to text). **Nothing was changed in SALEEM.**

| Date | What | Effect on SALEEM | Recommendation |
|---|---|---|---|
| 2027-01-01 | Gemini 3.6 Flash (main model) doubles: $0.75 → $1.50 per million input tokens, $3.75 → $7.50 output | an AI check costs about twice as much: text about $0.007 → $0.014, 30 s clip about $0.03 → $0.07 | expect it in the budget; the price list in the code (`pipeline/cost.ts`) must be updated that day, or the recorded costs are half of the bill |
| 2027-02-26 | OpenAI ends `whisper-1` | SALEEM's last transcription fallback stops; the two Gemini models before it are not affected | choose a replacement in January. `gpt-transcribe` ($0.0045 a minute) is documented without time stamps, which SALEEM needs to point to the moment of a violation: test before choosing |
| 2027-05-07 | Google ends Gemini 3.1 Flash-Lite (fallback model) | without a change, no Gemini fallback | test `gemini-3.5-flash-lite` ($0.30 / $2.50) with `backend/bench/run-real.mjs` in spring |

**Now:** check in Google AI Studio that the production key belongs to a project with billing. The free tier allows 20
requests a day for the main model; after that every check uses the weaker fallback model, and Google may use free-tier
content to improve its products.
