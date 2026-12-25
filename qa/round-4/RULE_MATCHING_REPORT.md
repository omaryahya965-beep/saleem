# Matching against the rulebook

- **SALEEM's own rule engine takes milliseconds** (rule checks 10–30 ms per advertisement in the benchmark). It is not a
  bottleneck and its logic was not touched.
- **Every applicable rule is still sent and must still be answered.** 234 rule rows per advertisement before and after,
  coverage "complete" in all benchmark cases. A rule the model leaves out stays "not evaluated"; it never becomes a pass.
- **Rules, sources, company rules, claims library and context are now read together** and beside the transcription, where
  they used to follow one another.
- **No rulebook cache was added.** With everything loaded in parallel near the database the reads cost no visible time, and
  a cache could apply an outdated rule. The active rulebook version is read on every check.

## Where the time really is: the answer

The model writes one sentence of justification for every rule, including the many that pass. The length of the answer,
not the rules sent, sets the time of the request (about 210 tokens per second).

**Compact answer (prepared, switched off).** Passed rules are returned as a list of codes; only failed, uncertain or
unverifiable rules carry a justification. Rules, evidence demands, quote checks and coverage rules are the same, and a
rule in neither list stays "not evaluated". Simulated effect: 2.5 s less per check, about half the output tokens.

It changes what the model is asked to write, so it can change what it finds. It must not be switched on
(`ANALYSIS_PROFILE=compact`) before a real-AI comparison on the main model shows no loss. That was not possible on
2026-12-25 (daily limit of the key), so it stays off.
Cost of the change for the reader: rules that passed would no longer show an individual AI justification.
