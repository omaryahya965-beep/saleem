# What depends on what

```
BEFORE (each arrow waits)
hash → frames → audio → original upload → frames+audio upload → save → start
     → transcription → [frame 1 → frame 2 → … → frame 62] → analysis → save step by step → done → report

AFTER
file chosen ─┬ hash
             ├ frames            (while the form is filled in, on the device only)
             └ audio
«start» → frames+audio upload → save → start ─┬ transcription ─────────────┐
                                    │         ├ rules, context, libraries  ├ analysis → rule engine → save → done → report
                                    │         └ frames (8 at a time) ──────┘                          ▲
                                    └ original upload ───────────────────────────────────────────────┘ must be stored
```

| Work | Really needs | So it may run beside |
|---|---|---|
| Hash, frames, audio | the file | each other, and the form |
| Transcription | the audio track | rules, context, frame loading, original upload |
| Analysis request | transcript, frames, rules, context | original upload |
| Rule engine | transcript, on-screen text, analysis answer, libraries | nothing (milliseconds) |
| Findings and rule rows | rule engine | blurring evidence, compliance log |
| «Done» | findings, rule rows, blurred evidence, run row, stored original | nothing |

## Kept in sequence on purpose

- **Transcription before analysis.** The model compares what is said with what is shown and written. Analysing pictures
  alone first would need a second paid request to find contradictions, or lose them.
- **Run row before «done»** (**new**). They were written at the same moment; a report opened in between could miss its run.
- **Unlinking frames that could not be blurred, after the findings exist** (**new**). It could run before them and change
  nothing.

## Limits on parallel work

Frames 8 at a time, analysis batches 2 at a time (only above 12 MB of pictures), uploads 10 at a time (**new**, was 6). After a failure that
ends the analysis, no further batch is sent.
