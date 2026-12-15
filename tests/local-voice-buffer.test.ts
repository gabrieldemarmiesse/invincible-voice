import { describe, expect, test } from "bun:test";
import { localBufferSeconds } from "../src/lib/streaming-voice";

describe("on-device speech buffer", () => {
  const long = "x".repeat(14 * 60); // About a minute of speech.

  test("starts after a short buffer when generation keeps well ahead", () => {
    expect(localBufferSeconds(long, 2, 1)).toBe(1.5);
  });

  test("buffers the shortfall up front when generation is slower than playback", () => {
    // 0.5x measured, 0.4x with the margin: 60% of the minute is missing at the end.
    expect(localBufferSeconds(long, 1, 2)).toBeCloseTo(1.5 + 60 * 0.6, 5);
  });

  test("never waits for more than the whole text", () => {
    expect(localBufferSeconds("Bonjour.", 0.1, 1)).toBe(1);
  });
});
