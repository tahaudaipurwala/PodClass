import { isDay, type PlanLesson } from "./plan";

export interface SavedPlan {
  examDate: string;
  minutesPerDay: number;
  lessons: PlanLesson[];
  /** Ids of tasks the person ticked. */
  done: string[];
}

const KEY = "podclass.plan.v1";

function box(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadPlan(storage: Pick<Storage, "getItem"> | null = box()): SavedPlan | null {
  try {
    const raw = storage?.getItem(KEY);
    if (!raw) return null;
    const v: unknown = JSON.parse(raw);
    if (typeof v !== "object" || v === null) return null;
    const o = v as Record<string, unknown>;
    if (typeof o["examDate"] !== "string" || !isDay(o["examDate"])) return null;
    if (typeof o["minutesPerDay"] !== "number" || !Array.isArray(o["lessons"])) return null;
    const lessons = o["lessons"].flatMap((l): PlanLesson[] => {
      if (typeof l !== "object" || l === null) return [];
      const r = l as Record<string, unknown>;
      return typeof r["id"] === "string" && /^lsn_[0-9a-f]{16}$/.test(r["id"]) && typeof r["title"] === "string" && typeof r["minutes"] === "number"
        ? [{ id: r["id"], title: r["title"].slice(0, 200), minutes: r["minutes"] }]
        : [];
    });
    const done = Array.isArray(o["done"]) ? o["done"].filter((x): x is string => typeof x === "string").slice(0, 2000) : [];
    return lessons.length > 0 ? { examDate: o["examDate"], minutesPerDay: o["minutesPerDay"], lessons, done } : null;
  } catch {
    return null;
  }
}

export function savePlan(plan: SavedPlan | null, storage: Pick<Storage, "setItem" | "removeItem"> | null = box()): void {
  try {
    if (plan === null) storage?.removeItem(KEY);
    else storage?.setItem(KEY, JSON.stringify(plan));
  } catch {
    /* a full or blocked store only means the plan is not remembered */
  }
}
