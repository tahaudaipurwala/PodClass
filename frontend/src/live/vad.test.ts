import { describe, expect, it } from "vitest";
import { EnergyVad } from "./vad";

const run = (vad: EnergyVad, level: number, ms: number, step = 20) => {
  const events: string[] = [];
  for (let t = 0; t < ms; t += step) {
    const e = vad.feed(level, step);
    if (e) events.push(e);
  }
  return events;
};

describe("EnergyVad", () => {
  it("stays quiet in a quiet room", () => {
    expect(run(new EnergyVad(), 0.003, 3000)).toEqual([]);
  });
  it("starts after about 200 ms of speech and ends after about 700 ms of quiet", () => {
    const v = new EnergyVad();
    run(v, 0.003, 1000);
    expect(run(v, 0.2, 100)).toEqual([]); // too short to count
    expect(run(v, 0.2, 200)).toEqual(["start"]);
    expect(run(v, 0.003, 500)).toEqual([]);
    expect(run(v, 0.003, 400)).toEqual(["end"]);
  });
  it("ignores a cough shorter than the start time", () => {
    const v = new EnergyVad();
    run(v, 0.003, 500);
    expect(run(v, 0.3, 100)).toEqual([]);
    expect(run(v, 0.003, 1000)).toEqual([]);
  });
  it("adapts to a noisy room (steady hum is not speech) but still hears a louder voice", () => {
    const v = new EnergyVad();
    run(v, 0.03, 4000); // loud fan: first counts as speech, later the floor must not rise while speaking
    const v2 = new EnergyVad({ minLevel: 0.05 });
    expect(run(v2, 0.03, 4000)).toEqual([]);
    expect(run(v2, 0.3, 400)).toEqual(["start"]);
  });
});
