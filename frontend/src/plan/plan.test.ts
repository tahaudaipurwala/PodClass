import { describe, expect, it } from "vitest";
import { isDay, localToday, makePlan, type PlanLesson } from "./plan";
import { loadPlan, savePlan } from "./storage";

const L = (n: number, minutes = 20): PlanLesson => ({ id: `lsn_${String(n).repeat(16)}`, title: `Lesson ${n}`, minutes });
const all = (p: ReturnType<typeof makePlan>) => p.days.flatMap((d) => d.tasks);

describe("makePlan", () => {
  it("runs from today to the day before the exam and puts study before reviews", () => {
    const p = makePlan([L(1)], "2026-12-30", 60, "2026-12-22");
    expect(p.days).toHaveLength(8);
    expect(p.days[0]!.date).toBe("2026-12-22");
    expect(p.days.at(-1)!.date).toBe("2026-12-29");
    const day = (kind: string, id?: string) => p.days.findIndex((d) => d.tasks.some((t) => t.kind === kind && (id === undefined || t.id === id)));
    expect(day("study")).toBe(0);
    expect(day("review", `review:${L(1).id}:1`)).toBe(1);
    expect(day("review", `review:${L(1).id}:2`)).toBe(3);
    expect(day("review", `review:${L(1).id}:3`)).toBe(7);
    expect(day("practise")).toBeGreaterThanOrEqual(5);
    expect(p.unplaced).toEqual([]);
    expect(p.neededPerDay).toBeNull();
  });
  it("never exceeds the daily minutes except for a single long task on an empty day", () => {
    const p = makePlan([L(1, 90), L(2, 20), L(3, 20)], "2027-01-10", 45, "2026-12-22");
    for (const d of p.days) if (d.tasks.length > 1) expect(d.minutes).toBeLessThanOrEqual(45);
    expect(p.days[0]!.tasks).toHaveLength(1); // the 90-minute lesson stands alone
  });
  it("lists what does not fit, with the minutes that would", () => {
    const p = makePlan([L(1, 30), L(2, 30), L(3, 30)], "2026-12-24", 30, "2026-12-22"); // two days, 60 minutes of room
    expect(p.unplaced.length).toBeGreaterThan(0);
    expect(p.neededPerDay).toBeGreaterThan(30);
    const ids = [...all(p), ...p.unplaced].map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length); // nothing lost, nothing twice
    expect(all(p).filter((t) => t.kind === "study").length + p.unplaced.filter((t) => t.kind === "study").length).toBe(3);
  });
  it("no task lands before it may: a review never comes before its study", () => {
    const p = makePlan([L(1), L(2), L(3), L(4)], "2027-01-20", 30, "2026-12-22");
    for (const l of [1, 2, 3, 4]) {
      const at = (id: string) => p.days.findIndex((d) => d.tasks.some((t) => t.id === id));
      const s = at(`study:${L(l).id}`);
      for (const n of [1, 2, 3]) {
        const r = at(`review:${L(l).id}:${n}`);
        if (r >= 0) expect(r).toBeGreaterThan(s);
      }
    }
  });
  it("refuses bad input in plain words", () => {
    expect(() => makePlan([L(1)], "2026-12-22", 30, "2026-12-22")).toThrow(/after today/);
    expect(() => makePlan([L(1)], "2026-02-31", 30, "2026-12-22")).toThrow(/valid exam date/);
    expect(() => makePlan([L(1)], "2027-01-01", 5, "2026-12-22")).toThrow(/10 and 600/);
    expect(() => makePlan([], "2027-01-01", 30, "2026-12-22")).toThrow(/at least one lesson/);
  });
  it("refuses a plan more than a year ahead", () => {
    expect(() => makePlan([L(1)], "9999-12-31", 30, "2026-12-22")).toThrow(/at most/);
    expect(() => makePlan([L(1)], "2027-12-22", 30, "2026-12-22")).not.toThrow();
  });
  it("counted from the day it was made, the review stays on its day", () => {
    const a = makePlan([L(1)], "2027-01-10", 60, "2026-12-22");
    const reviewDay = (p: typeof a) => p.days.find((d) => d.tasks.some((t) => t.id === `review:${L(1).id}:1`))!.date;
    expect(reviewDay(a)).toBe("2026-12-23"); // same answer whenever the page is opened again, because the start day is saved
    expect(reviewDay(makePlan([L(1)], "2027-01-10", 60, "2026-12-22"))).toBe("2026-12-23");
  });
  it("date helpers", () => {
    expect(isDay("2028-02-29")).toBe(true);
    expect(isDay("2027-02-29")).toBe(false);
    expect(localToday(new Date(2026, 11, 22, 23, 59))).toBe("2026-12-22");
  });
});

describe("plan storage", () => {
  const fake = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; };
  it("round-trips, and ignores damaged or foreign data", () => {
    const s = fake();
    const plan = { examDate: "2027-01-01", minutesPerDay: 30, lessons: [L(1)], createdOn: "2026-12-22", done: ["study:x"] };
    savePlan(plan, s);
    expect(loadPlan(s)).toEqual(plan);
    s.setItem("podclass.plan.v1", "{nope");
    expect(loadPlan(s)).toBeNull();
    s.setItem("podclass.plan.v1", JSON.stringify({ ...plan, lessons: [{ id: "<script>", title: "x", minutes: 5 }] }));
    expect(loadPlan(s)).toBeNull();
    savePlan(null, s);
    expect(loadPlan(s)).toBeNull();
  });
  it("a blocked store does not throw", () => {
    const bad = { getItem: () => { throw new Error("no"); }, setItem: () => { throw new Error("no"); }, removeItem: () => { throw new Error("no"); } };
    expect(loadPlan(bad)).toBeNull();
    expect(() => savePlan({ examDate: "2027-01-01", minutesPerDay: 30, lessons: [L(1)], createdOn: "2026-12-22", done: [] }, bad)).not.toThrow();
  });
});
