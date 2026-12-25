# Accuracy

**Result: nothing the AI receives has changed, except that a repeated picture is sent once. In 64 real checks Round 4 found
34 of 34 expected violations, the live release 33 of 34** ([real results](REAL_AI_RESULTS.md)).

| Check | Result |
|---|---|
| Complete requests compared by fingerprint, before and after: text, image, 10 s video (transcription and analysis), silent video | identical, byte for byte |
| Clips of still graphics | same request with fewer repeated pictures (see [VIDEO_ANALYSIS_REPORT.md](VIDEO_ANALYSIS_REPORT.md)) |
| Rule cases with known answers (project gate, rules SALEEM checks itself) | 36 of 36 found, 0 false alarms; identical to the recorded result of 2026-11-29 |
| Benchmark ads | same status, 3 findings, 234 rule rows, complete coverage |
| Model, instructions, answer format, rules, thresholds | unchanged |

## Rejected because they could cost accuracy

Fewer frames per second, smaller pictures, a smaller model, leaving out rules, and splitting speech and picture analysis.
The compact answer is prepared but switched off: a real comparison on the main model was not possible.

## Not proven

- That leaving out repeated pictures can never change an answer: no loss was seen in 12 real checks of two clips.
- Speech accuracy with real voices, several speakers or a real street: only synthetic speech was tested.

## Found on the way

The older evaluation `eval:v2` fails (1 of 19 expected findings), on the live release in exactly the same way. It reads the
finance rules from an early database file in which they are still drafts, and drafts are rightly not applied. The product is
not affected, but these 24 finance cases protect nothing until their rule copy is renewed. They are not part of the gate.
