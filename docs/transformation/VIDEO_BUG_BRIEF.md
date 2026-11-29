# Urgent bug fix — video audio extraction and transcription pipeline (owner, 2026-11-29)

Verbatim owner instruction, relayed by the coordinator.

There is a critical bug in SALEEM's video analysis workflow. When I upload and analyze a video that clearly contains
spoken Arabic, the analysis report incorrectly states that no speech or extracted transcript exists. This is
unacceptable for a regulatory compliance platform that must analyze spoken advertising claims. Investigate and fix the
root cause across the entire video processing pipeline.

## 1. Reproduce the Bug

- Inspect the most recently analyzed video and its analysis records.
- Verify that the original video contains a valid audio track.
- Confirm that audible speech exists.
- Reproduce the problem using the same video locally.
- Inspect browser console errors, network requests, Edge Function logs and database records.
- Determine exactly where the transcript is lost or fails to be generated.

Do not assume that the video contains no speech.

## 2. Inspect the Complete Processing Pipeline

Trace every stage: 1. Video upload. 2. Audio track detection. 3. Browser-side audio extraction. 4. Audio decoding and
format conversion. 5. WAV generation. 6. Audio upload to storage. 7. Backend audio retrieval. 8. Gemini transcription.
9. Alternative Gemini model transcription. 10. OpenAI transcription fallback. 11. Transcript parsing. 12. Timestamp
extraction. 13. Database persistence. 14. Compliance engine integration. 15. Transcript rendering in the final report.

Identify and fix the exact failing stage.

## 3. Fix Audio Extraction

Verify: MP4, MOV and WebM compatibility; audio codec compatibility; correct audio decoding; sample rate conversion;
audio duration; channel conversion; audio file integrity; non-empty audio buffers; actual audio volume and speech
presence; browser compatibility; asynchronous processing and race conditions.

Ensure that video analysis does not start prematurely before required audio extraction or upload finishes. If
browser-side audio extraction fails, implement a reliable supported fallback. Do not silently discard the audio track.
Do not treat an extraction failure as proof that the video contains no speech.

## 4. Verify Gemini and OpenAI Transcription

Preserve the existing provider architecture: Gemini Primary → Gemini Alternative → OpenAI Fallback.

Verify that: the actual audio content reaches the selected transcription provider; the correct MIME type is used; the
selected model supports the requested audio format; Arabic and Saudi dialect speech are correctly processed; long audio
is handled appropriately; valid transcription responses are parsed correctly; segment timestamps are preserved;
provider errors are handled correctly; empty or suspicious transcription responses trigger appropriate verification
and bounded retry or fallback when justified.

Review the current OpenAI transcription adapter and its actual capabilities. A successful API response does not
necessarily mean that transcription succeeded. Never fabricate a transcript.

## 5. Distinguish Transcription States

Processing audio; transcription in progress; transcription completed; no audio track detected; no speech detected;
audio extraction failed; transcription provider failed; partial transcription; transcription requires review.

Never display «لا يوجد كلام في المقطع» when the actual problem is: audio extraction failure; missing audio upload;
provider timeout; invalid API response; parsing error; unsupported audio format; database persistence failure.

Only report that no speech exists when supported by successful audio processing and reliable evidence.

## 6. Integrate Speech Into Compliance Analysis

The extracted transcript must be included in the compliance analysis: spoken advertising claims, financial claims,
health claims, promotional statements, mandatory disclosures, prohibited expressions, relevant regulatory
requirements. Connect spoken findings to the corresponding transcript segments and timestamps. If transcription fails,
do not present the video as fully evaluated or fully compliant. Clearly indicate which parts could not be assessed.

## 7. Improve the Transcript Display

Display the complete extracted Arabic transcript, accurate timestamps where available, individual speech segments,
uncertain or unclear speech, relevant spoken evidence. Allow users to click a timestamp and navigate to the
corresponding position in the video where supported. Proper Arabic RTL rendering. Do not show an empty transcript when
valid transcript data exists in the database.

## 8. Real End-to-End Verification

Test with actual videos containing: clear Arabic speech; Saudi dialect speech; speech with background music; multiple
speakers; quiet speech; music without speech; completely silent video; video without an audio track; unsupported or
corrupted audio; Gemini failure followed by OpenAI transcription fallback.

For every test verify: audio extraction; transcription generation; correct database storage; correct report display;
timestamp accuracy; integration with regulatory evaluation; correct error handling.

Use synthetic or owner-authorized media. Use the remaining previously approved live API testing budget only. Do not
exceed the total US$5 cap across all previous and new live tests.

## 9. Regression Protection

Automated tests for: a valid video with spoken Arabic; failed audio extraction; empty provider responses; invalid
transcript responses; missing audio files; provider fallback; transcript persistence; transcript rendering; prevention
of falsely reporting "no speech"; prevention of marking unassessed spoken content as compliant. Preserve existing AI
usage accounting and duplicate-execution protection.

## 10. Execution Requirements

A functional bug fix, not a theoretical audit. Fix the actual implementation; do not merely change the displayed error
message. Coordinate with the parallel workstreams. Respect the machine's limited memory and serialize
resource-intensive tests. Preserve all existing functionality, demo accounts, security fixes and regulatory
improvements. Do not push, merge or deploy anything without owner approval.

## 11. Final Report

Exact root cause; failing pipeline stage; files modified; audio extraction results; actual Gemini transcription
results; actual OpenAI fallback results; before-and-after behavior; test results; API consumption; remaining
limitations. Demonstrate that a newly uploaded video containing Arabic speech produces a real, readable transcript and
that its spoken content is included in the compliance analysis.
