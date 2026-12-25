# What still takes time

1. **The AI's answer** is now 90 % or more of the server's work. SALEEM can only shorten it by asking for a shorter answer
   (prepared: compact), a faster model, or a paid priority tier. All three need the owner's decision.
2. **Transcription comes before the analysis** (3–11 s). Kept on purpose: the model compares speech with pictures.
3. **The original upload** decides on slow connections. Shortening it means a smaller file, which would change the stored
   evidence. Not proposed.
4. **Slow provider days.** The main model took 28–70 s for a text on 2026-12-25, and 8 of 93 requests to the fallback model
   never answered. A silent fallback request is now repeated after 45 s instead of 90 s.
5. **The first request after a quiet period** wakes the hosting platform: about 3 s more on sign-in. Opening
   the sign-in page now sends the first request to the two services involved, which takes about a second off each while the
   visitor is still reading. It is no regular traffic and starts no demo session.

## Known limits

- Very faint text (under about 13 % opacity) on an unchanged picture can be treated as the same picture.
- A closed tab still stops an upload. It continues when SALEEM is opened again in the same browser within a day; from
  another browser or device the file has to be uploaded again. After ten minutes the check is closed with the reason «the file
  did not arrive»; the upload can still finish it afterwards.
- The time limit of the hosted functions was not verified for the worst case (several slow providers in a row).

Dates of the providers: [PROVIDER_COMPATIBILITY.md](PROVIDER_COMPATIBILITY.md).
