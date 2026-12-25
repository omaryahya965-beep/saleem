# Video and pictures

## Sampling: unchanged

One frame per second, at most 60, plus the first and the last. A disclaimer visible for a second or more in a clip of up
to a minute is still sampled. Nothing shorter than before is caught, nothing that was caught is skipped.

## Pictures that repeat are sent once

Most advertisements hold a graphic for several seconds; the same picture went to the model once per second. A frame is now
treated as a repeat only when **every** block of the picture is practically identical to the last kept one.

| Measured (8×8 blocks, brightness difference 0–255) | Largest block difference |
|---|---|
| The same still graphic after video compression | up to 2.8 |
| **Limit** | **3** |
| Faintest test text appearing (9 px high at 20 % opacity) | 4.6 and more |
| Any camera picture against the next one | more than 80 |

The comparison is against the last *kept* picture, so a slow fade adds up and is sent as soon as it passes the limit.
The model still receives the full period each picture was on screen.

| Clip | Samples | Pictures sent before | after |
|---|---|---|---|
| 60 s of changing graphics | 61 | 33 | 28 |
| 15 s of changing graphics | 16 | 11 | 8 |
| 5 s of changing graphics | 6 | 5 | 4 |
| Camera-like clips, 30 s and 60 s | 31 / 61 | 31 / 61 | 31 / 61 |

(Byte-identical pictures were already sent once before Round 4.)

**Known limit:** text fainter than about 13 % opacity on an otherwise unchanged picture can fall under the limit. It is
practically unreadable for a viewer too. The margin between compression noise (2.8) and the limit (3) comes from synthetic
clips. In the real-AI runs a claim shown for 1.3 s was found every time ([real results](REAL_AI_RESULTS.md)).

## Loading and sending

- Frames were fetched by the function one by one; now 8 at a time, while the transcription runs, in the original order.
- They are uploaded 10 at a time (6 before), and prepared from the moment the file is chosen.
- The original video no longer holds back the start. The report still waits until it is stored.

## Not changed, and why

- **Picture resolution (768 px).** Lowering it saves tokens but risks small Arabic text. It needs a real-AI test.
- **Fewer frames per second.** Would miss brief disclaimers. Rejected.
- **Transcription and picture analysis at the same time.** The model compares speech with pictures and text; separating
  them needs a second paid request or loses contradictions. Rejected.
