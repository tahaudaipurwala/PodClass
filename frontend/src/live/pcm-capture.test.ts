import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** Runs the AudioWorklet file in a tiny fake worklet scope and feeds it a known sine wave. */
function run(rate: number, seconds: number, hz = 440) {
  let Processor: (new () => { process(i: Float32Array[][]): boolean; port: { postMessage(b: ArrayBuffer): void } }) | undefined;
  const posted: Int16Array[] = [];
  const scope = {
    sampleRate: rate,
    AudioWorkletProcessor: class { port = { postMessage: (b: ArrayBuffer) => { posted.push(new Int16Array(b)); } }; },
    registerProcessor: (_: string, c: typeof Processor) => { Processor = c; },
  };
  new Function(...Object.keys(scope), readFileSync("public/worklets/pcm-capture.js", "utf8"))(...Object.values(scope));
  const p = new Processor!();
  const total = Math.floor(rate * seconds);
  for (let off = 0; off < total; off += 128) {
    const block = new Float32Array(128).map((_, i) => 0.5 * Math.sin((2 * Math.PI * hz * (off + i)) / rate));
    p.process([[block]]);
  }
  return posted;
}

describe("pcm-capture worklet", () => {
  for (const rate of [48000, 44100, 16000]) {
    it(`turns ${rate} Hz microphone audio into 16 kHz PCM16 frames of 40 ms`, () => {
      const frames = run(rate, 1);
      expect(frames.every((f) => f.length === 640)).toBe(true);
      expect(frames.length).toBeGreaterThanOrEqual(24);
      expect(frames.length).toBeLessThanOrEqual(25); // 1 s = 25 frames of 40 ms
      const all = frames.flatMap((f) => [...f]);
      // pitch preserved: count zero crossings of a 440 Hz tone over the frames => about 440 per second
      let crossings = 0;
      for (let i = 1; i < all.length; i++) if ((all[i - 1]! < 0) !== (all[i]! < 0)) crossings++;
      const hz = (crossings / 2) / (all.length / 16000);
      expect(hz).toBeGreaterThan(425);
      expect(hz).toBeLessThan(455);
      expect(Math.max(...all)).toBeGreaterThan(14000); // 0.5 amplitude of 32767, not clipped or silent
      expect(Math.max(...all)).toBeLessThan(17500);
    });
  }
});
