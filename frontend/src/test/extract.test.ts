import { describe, expect, it } from "vitest";
import { encodeWavBuffer, frameTimes, samePicture } from "@/lib/extract";

describe("frameTimes", () => {
  it("samples 1/s with first and last frame", () => {
    expect(frameTimes(5)).toEqual([0, 1, 2, 3, 4, 4.95]);
  });
  it("caps long clips at 60 samples + first/last", () => {
    const t = frameTimes(90);
    expect(t.length).toBeLessThanOrEqual(62);
    expect(t[0]).toBe(0);
    expect(t.at(-1)).toBeCloseTo(89.95, 2);
    expect([...t].sort((a, b) => a - b)).toEqual(t);
  });
  it("handles unknown duration", () => {
    expect(frameTimes(NaN)).toEqual([0]);
  });
});

describe("encodeWav", () => {
  it("writes a mono 16 kHz PCM16 header and clamps samples", () => {
    const v = new DataView(encodeWavBuffer(new Float32Array([0, 1, -1, 2]), 16000));
    const tag = (o: number) => String.fromCharCode(...[0, 1, 2, 3].map((i) => v.getUint8(o + i)));
    expect(tag(0)).toBe("RIFF");
    expect(tag(8)).toBe("WAVE");
    expect(v.getUint16(22, true)).toBe(1);
    expect(v.getUint32(24, true)).toBe(16000);
    expect(v.getUint32(40, true)).toBe(8);
    expect(v.getInt16(46, true)).toBe(32767);
    expect(v.getInt16(48, true)).toBe(-32768);
    expect(v.getInt16(50, true)).toBe(32767);
  });
});

describe("samePicture (still pictures are sent to the model once)", () => {
  const W = 100;
  const H = 60;
  const picture = (at: (x: number, y: number) => number) => {
    const d = new Uint8ClampedArray(W * H * 4).fill(255);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) d.fill(at(x, y), (y * W + x) * 4, (y * W + x) * 4 + 3);
    return d;
  };
  const still = picture(() => 120);

  it("ignores compression noise", () => {
    expect(
      samePicture(
        still,
        picture((x, y) => 120 + ((x * 7 + y * 3) % 5) - 2),
        W,
        H,
      ),
    ).toBe(true);
  });
  it("sees one faint line of small text in a corner", () => {
    // Strokes 25 levels lighter than the background on a fifth of the pixels of one 8 px high line, 24 px long.
    const text = picture((x, y) => (y >= 48 && y < 56 && x < 24 && (x + y) % 5 === 0 ? 145 : 120));
    expect(samePicture(still, text, W, H)).toBe(false);
  });
  it("sees a change at the edge that does not fill a block, and one of colour only", () => {
    expect(
      samePicture(
        still,
        picture((x, y) => (x >= 98 && y >= 58 ? 200 : 120)),
        W,
        H,
      ),
    ).toBe(false);
    const red = still.slice();
    for (let i = 0; i < 8 * 4; i += 4) red[i] = 200;
    expect(samePicture(still, red, W, H)).toBe(false);
  });
});
