// @vitest-environment node
import { mkdirSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { crc32, makeZip } from "./zip";
import { parseWav } from "./wav";
import { wavToMp3 } from "./mp3";
import { makeSrt, makeTranscript, fileSlug } from "./captions";
import type { Podcast } from "../api/types";

function wavOf(seconds: number, rate = 24000, channels = 1): Uint8Array {
  const n = Math.floor(seconds * rate) * channels;
  const out = new Uint8Array(44 + n * 2);
  const v = new DataView(out.buffer);
  const put = (at: number, s: string) => [...s].forEach((c, i) => (out[at + i] = c.charCodeAt(0)));
  put(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); put(8, "WAVE"); put(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, channels, true); v.setUint32(24, rate, true);
  v.setUint32(28, rate * channels * 2, true); v.setUint16(32, channels * 2, true); v.setUint16(34, 16, true);
  put(36, "data"); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(Math.sin(i / channels / 20) * 12000), true);
  return out;
}

const podcast = (durations: Array<number | null>): Podcast => ({
  id: "pod_1", status: "ready", title: "Plants & Light: a chat!", language: "en", hosts: 2, minutes: 5,
  voices: {} as Podcast["voices"], word_count: 10, error: null, created_at: 1, updated_at: 1,
  audio: { status: "done" } as Podcast["audio"],
  turns: durations.map((d, i) => ({ index: i, speaker: i % 2 === 0 ? "presenter" : "expert", text: `Line ${i}\nsecond line`, audio_url: null, duration_ms: d })),
});

describe("zip", () => {
  it("matches the standard CRC-32 check value", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });
  it("writes a valid archive, and refuses duplicate names", () => {
    const zip = makeZip([{ name: "a.txt", data: new TextEncoder().encode("hello") }, { name: "parts/é.wav", data: wavOf(0.1) }]);
    expect(String.fromCharCode(...zip.subarray(0, 2))).toBe("PK");
    expect(() => makeZip([{ name: "x", data: new Uint8Array() }, { name: "x", data: new Uint8Array() }])).toThrow(/Two files/);
    if (process.env["EXPORT_OUT"]) {
      mkdirSync(process.env["EXPORT_OUT"], { recursive: true });
      writeFileSync(`${process.env["EXPORT_OUT"]}/test.zip`, zip);
    }
  });
});

describe("wav and mp3", () => {
  it("reads WAV headers and refuses other things", () => {
    const w = parseWav(wavOf(0.5, 16000));
    expect(w.sampleRate).toBe(16000);
    expect(w.samples.length).toBe(8000);
    expect(() => parseWav(new TextEncoder().encode("not audio at all, definitely not audio ".repeat(3)))).toThrow(/not a WAV/);
  });
  it("makes an MP3 about the right length from mono and stereo audio", async () => {
    const progress: number[] = [];
    const mp3 = await wavToMp3(wavOf(3, 24000), (f) => progress.push(f));
    expect(mp3.length).toBeGreaterThan(3 * 128000 / 8 * 0.8);
    expect(mp3.length).toBeLessThan(3 * 128000 / 8 * 1.3);
    expect(progress.at(-1)).toBe(1);
    const stereo = await wavToMp3(wavOf(1, 24000, 2));
    expect(stereo.length).toBeGreaterThan(1000);
    if (process.env["EXPORT_OUT"]) writeFileSync(`${process.env["EXPORT_OUT"]}/test.mp3`, mp3);
  }, 30000);
});

describe("captions", () => {
  it("times subtitles like the player does (a pause before each later turn)", () => {
    const srt = makeSrt(podcast([2000, 3000]));
    expect(srt).toContain("1\n00:00:00,000 --> 00:00:02,000\nPresenter: Line 0 second line");
    expect(srt).toMatch(/2\n00:00:02,\d{3} --> 00:00:05,\d{3}\nExpert:/);
  });
  it("gives no subtitles until every part is voiced, and a readable transcript and file name", () => {
    expect(makeSrt(podcast([2000, null]))).toBe("");
    expect(makeTranscript(podcast([1, 1]))).toContain("Presenter: Line 0\nsecond line");
    expect(fileSlug("Plants & Light: a chat!")).toBe("plants-light-a-chat");
    expect(fileSlug("???")).toBe("podcast");
  });
});
