# Speech to text

## What was found

| Finding | Evidence |
|---|---|
| Only the audio track is sent, never the video | code; 16 kHz mono WAV from the browser |
| Usually 3–11 s, but two recorded calls took 60 s and 95 s | real runs of 2026-11-29 |
| One slow call used up the time of its own fallback | `chain.ts`: the first link could take the whole deadline |
| A new version with only a new caption paid for the same transcript again | no reuse existed |
| The rules, context and frames waited for the transcript although they do not need it | function code |

## What changed

1. **A ceiling of 45 s per attempt while another provider is still available.** A hanging call is given up and the next
   link answers. The last link keeps all the remaining time, so nothing that used to succeed late is lost for good.
   Measured with a scripted hang: finished after 55 s; before, the same hang used the whole deadline first.
2. **A transcript is reused only when all of these are true:** same advertisement, same recording (fingerprint computed
   by the server from the audio itself), same model and transcription version, earlier check completed, and nothing in the
   transcript marked uncertain or for human review. Otherwise it is transcribed again. The analysis is always repeated.
   The same recording in *another* advertisement is transcribed again: nothing crosses advertisements or accounts.
3. **Rules, context and frames load while the transcription runs.**

## What did not change

Model, instructions, language handling, timestamps, speech detection, double check of silent tracks against the original,
validation, and the OpenAI/Whisper fallback. **The words sent and received are the same as before**, so the accuracy of a
transcription is the accuracy of the live release: Round 4 neither improved nor reduced it.

## Real test

Synthetic Saudi speech, also with noise, music and mixed languages: the same quality before and after. Prices, the phone
number and places were right ([real results](REAL_AI_RESULTS.md)). Real voices and several speakers were not tested.

## Needs a decision

OpenAI announced the end of `whisper-1` for **2027-02-26**. It is SALEEM's last transcription fallback. A replacement is a
provider/model change and therefore waits for the owner's approval ([provider changes](PROVIDER_COMPATIBILITY.md)).
