// Server-side audio evidence for the transcription stage (VIDEO bug, 2026-11-29). Pure functions over bytes, so the
// analyze function and Vitest share them. Nothing here trusts the browser: the WAV and its probe are produced by the
// uploader's browser, so the server measures what it actually received before deciding anything about speech.

/** Media type of a stored object: the storage Content-Type when it is a real media type, else from the file name. */
export function mediaTypeOf(blobType: string | null | undefined, fileName: string): string {
  const type = (blobType ?? "").split(";")[0]!.trim().toLowerCase();
  if (type && type !== "application/octet-stream" && !type.startsWith("text/")) return type === "audio/x-wav" ? "audio/wav" : type;
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  const byExt: Record<string, string> = {
    wav: "audio/wav", mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", qt: "video/quicktime", webm: "video/webm",
    m4a: "audio/mp4", mp3: "audio/mpeg", ogg: "audio/ogg", flac: "audio/flac",
  };
  return byExt[ext] ?? (type || "application/octet-stream");
}

/** Re-types a blob (storage may serve octet-stream or an empty type) without copying it. */
export function withType(blob: Blob, type: string): Blob {
  return blob.type === type ? blob : new Blob([blob], { type });
}

const ascii = (s: string) => Array.from(s, (c) => c.charCodeAt(0));

function indexOf(bytes: Uint8Array, needle: number[], from = 0): number {
  const first = needle[0]!;
  outer: for (let i = bytes.indexOf(first, from); i !== -1 && i <= bytes.length - needle.length; i = bytes.indexOf(first, i + 1)) {
    for (let j = 1; j < needle.length; j++) if (bytes[i + j] !== needle[j]) continue outer;
    return i;
  }
  return -1;
}

/**
 * Does the container declare an audio stream? MP4/MOV: a `hdlr` box with handler type `soun`. WebM/Matroska: an audio
 * codec id (`A_OPUS`, `A_VORBIS`, `A_AAC`…). True/false when the container was recognised, null when it was not (then
 * nothing is concluded and the file is transcribed). Scans the whole file: a non-faststart MP4 keeps `moov` at the end.
 */
export function containerHasAudio(bytes: Uint8Array): boolean | null {
  if (bytes.length < 12) return null;
  const isMp4 = indexOf(bytes.subarray(0, 64), ascii("ftyp")) !== -1 || indexOf(bytes, ascii("moov")) !== -1;
  const isMkv = bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
  if (isMp4) {
    const hdlr = ascii("hdlr");
    let found = false;
    let sawHandler = false;
    for (let i = indexOf(bytes, hdlr); i !== -1; i = indexOf(bytes, hdlr, i + 4)) {
      // hdlr: size(4) 'hdlr' version+flags(4) pre_defined/component type(4) handler_type(4)
      const h = String.fromCharCode(...bytes.subarray(i + 12, i + 16));
      if (h.length === 4) sawHandler = true;
      if (h === "soun") { found = true; break; }
    }
    return found ? true : sawHandler ? false : null;
  }
  if (isMkv) {
    if (["A_OPUS", "A_VORBIS", "A_AAC", "A_MPEG", "A_PCM", "A_FLAC", "A_AC3", "A_EAC3"].some((c) => indexOf(bytes, ascii(c)) !== -1)) return true;
    // Tracks element (0x1654AE6B) present but no audio codec: video only.
    return indexOf(bytes, [0x16, 0x54, 0xae, 0x6b]) !== -1 ? false : null;
  }
  return null;
}

export interface WavInfo {
  /** RIFF/WAVE PCM16 header and a nonempty data chunk. */
  valid: boolean;
  sampleRate: number;
  channels: number;
  seconds: number;
  /** Loudest 50 ms window (dBFS) and the share of 50 ms windows within 30 dB of it. */
  peakDb: number;
  activeRatio: number;
}

const INVALID: WavInfo = { valid: false, sampleRate: 0, channels: 0, seconds: 0, peakDb: -120, activeRatio: 0 };

/** Inspects a PCM16 WAV (the browser's 16 kHz mono track): integrity, duration and how loud it actually is. */
export function inspectWav(bytes: Uint8Array): WavInfo {
  if (bytes.length < 44 || String.fromCharCode(...bytes.subarray(0, 4)) !== "RIFF" || String.fromCharCode(...bytes.subarray(8, 12)) !== "WAVE") return INVALID;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 12;
  let fmt: { channels: number; rate: number; bits: number; format: number } | null = null;
  while (offset + 8 <= bytes.length) {
    const id = String.fromCharCode(...bytes.subarray(offset, offset + 4));
    const size = view.getUint32(offset + 4, true);
    const body = offset + 8;
    if (id === "fmt " && body + 16 <= bytes.length) {
      fmt = { format: view.getUint16(body, true), channels: view.getUint16(body + 2, true), rate: view.getUint32(body + 4, true), bits: view.getUint16(body + 14, true) };
    } else if (id === "data") {
      if (!fmt || fmt.format !== 1 || fmt.bits !== 16 || !fmt.channels || !fmt.rate) return INVALID;
      const end = Math.min(bytes.length, body + size);
      const frames = Math.floor((end - body) / (2 * fmt.channels));
      if (frames <= 0) return { ...INVALID, sampleRate: fmt.rate, channels: fmt.channels };
      const win = Math.max(1, Math.round(fmt.rate * 0.05));
      const rms: number[] = [];
      for (let start = 0; start < frames; start += win) {
        let sum = 0;
        const stop = Math.min(frames, start + win);
        for (let f = start; f < stop; f++) {
          const s = view.getInt16(body + f * 2 * fmt.channels, true) / 32768;
          sum += s * s;
        }
        rms.push(Math.sqrt(sum / (stop - start)));
      }
      const db = rms.map((r) => 20 * Math.log10(Math.max(r, 1e-6))); // floor -120 dBFS
      const peakDb = Math.max(...db);
      return {
        valid: true, sampleRate: fmt.rate, channels: fmt.channels, seconds: frames / fmt.rate,
        peakDb: Math.round(peakDb * 10) / 10,
        activeRatio: Math.round((db.filter((d) => d > peakDb - 30 && d > -60).length / db.length) * 100) / 100,
      };
    }
    offset = body + size + (size % 2);
  }
  return INVALID;
}

/**
 * Below this loudest-window level a track is digital silence (or a decode that produced zeros): no speech can be in it.
 * Quiet speech recorded on a phone sits around -35…-20 dBFS; -60 dBFS leaves a wide margin.
 */
export const SILENT_PEAK_DB = -60;
