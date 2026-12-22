import { describe, expect, it } from "vitest";
import { addResult, loadHistory, tallyTopics, weakTopics, type QuizResult } from "./history";

const fake = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };
const R = (over: Partial<QuizResult> = {}): QuizResult => ({ lessonId: "lsn_0123456789abcdef", title: "Ohm", at: 1, score: 2, total: 3, seconds: 30, topics: { Ohm: { right: 1, total: 2 }, Units: { right: 1, total: 1 } }, ...over });

describe("quiz history", () => {
  it("keeps results, drops damaged ones, and survives blocked storage", () => {
    const s = fake();
    addResult(R(), s);
    addResult(R({ at: 2, score: 3 }), s);
    expect(loadHistory(s).map((r) => r.at)).toEqual([1, 2]);
    s.setItem("podclass.quiz-history.v1", JSON.stringify([R(), { nonsense: true }, R({ score: 9 }), R({ total: 0 })]));
    expect(loadHistory(s)).toHaveLength(1);
    s.setItem("podclass.quiz-history.v1", "{bad");
    expect(loadHistory(s)).toEqual([]);
    const blocked = { getItem: () => { throw new Error("x"); }, setItem: () => { throw new Error("x"); } };
    expect(loadHistory(blocked)).toEqual([]);
    expect(() => addResult(R(), blocked)).not.toThrow();
  });
  it("caps the history at 100 results", () => {
    const s = fake();
    for (let i = 0; i < 120; i++) addResult(R({ at: i }), s);
    const all = loadHistory(s);
    expect(all).toHaveLength(100);
    expect(all[0]!.at).toBe(20);
  });
  it("weak topics: under 60% right, at least 2 answers, worst first", () => {
    const weak = weakTopics([
      R({ topics: { Ohm: { right: 0, total: 2 }, Units: { right: 1, total: 1 }, Heat: { right: 1, total: 3 } } }),
      R({ topics: { Ohm: { right: 1, total: 2 }, Solo: { right: 0, total: 1 } } }),
    ]);
    expect(weak.map((t) => t.topic)).toEqual(["Ohm", "Heat"]); // Ohm 1 of 4 is worse than Heat 1 of 3
  });
  it("tallies by topic and names a blank topic General", () => {
    expect(tallyTopics([{ topic: "A", right: true }, { topic: "A", right: false }, { topic: " ", right: true }])).toEqual({ A: { right: 1, total: 2 }, General: { right: 1, total: 1 } });
  });
});
