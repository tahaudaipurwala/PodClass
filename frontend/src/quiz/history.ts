export interface QuizResult {
  lessonId: string;
  title: string;
  at: number;
  score: number;
  total: number;
  seconds: number;
  topics: Record<string, { right: number; total: number }>;
}
export interface WeakTopic {
  topic: string;
  right: number;
  total: number;
}

const KEY = "podclass.quiz-history.v1";
const MAX_RESULTS = 100;

function box(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function clean(v: unknown): QuizResult | null {
  if (typeof v !== "object" || v === null) return null;
  const o = v as Record<string, unknown>;
  if (typeof o["lessonId"] !== "string" || typeof o["title"] !== "string" || typeof o["at"] !== "number") return null;
  const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : null);
  const score = num(o["score"]);
  const total = num(o["total"]);
  const seconds = num(o["seconds"]);
  if (score === null || total === null || seconds === null || total === 0 || score > total) return null;
  const topics: QuizResult["topics"] = {};
  if (typeof o["topics"] === "object" && o["topics"] !== null) {
    for (const [name, t] of Object.entries(o["topics"] as Record<string, unknown>).slice(0, 50)) {
      const r = (t as Record<string, unknown> | null) ?? {};
      const right = num(r["right"]);
      const all = num(r["total"]);
      if (right !== null && all !== null && all > 0 && right <= all) topics[name.slice(0, 40)] = { right, total: all };
    }
  }
  return { lessonId: o["lessonId"], title: o["title"].slice(0, 200), at: o["at"], score, total, seconds, topics };
}

export function loadHistory(storage: Pick<Storage, "getItem"> | null = box()): QuizResult[] {
  try {
    const raw = storage?.getItem(KEY);
    if (!raw) return [];
    const list: unknown = JSON.parse(raw);
    return Array.isArray(list) ? list.flatMap((x) => { const r = clean(x); return r ? [r] : []; }).slice(-MAX_RESULTS) : [];
  } catch {
    return [];
  }
}

export function clearHistory(storage: Pick<Storage, "removeItem"> | null = box()): void {
  try {
    storage?.removeItem(KEY);
  } catch {
    /* nothing to clear */
  }
}

export function addResult(result: QuizResult, storage: (Pick<Storage, "getItem" | "setItem">) | null = box()): QuizResult[] {
  const next = [...loadHistory(storage), result].slice(-MAX_RESULTS);
  try {
    storage?.setItem(KEY, JSON.stringify(next));
  } catch {
    /* not remembered: the quiz itself still worked */
  }
  return next;
}

/** Topics where fewer than 60% of answers were right, worst first; a topic needs at least 2 answers to count. */
export function weakTopics(history: QuizResult[]): WeakTopic[] {
  const sums = new Map<string, WeakTopic>();
  for (const r of history) {
    for (const [topic, t] of Object.entries(r.topics)) {
      const s = sums.get(topic) ?? { topic, right: 0, total: 0 };
      s.right += t.right;
      s.total += t.total;
      sums.set(topic, s);
    }
  }
  return [...sums.values()].filter((t) => t.total >= 2 && t.right / t.total < 0.6).sort((a, b) => a.right / a.total - b.right / b.total || b.total - a.total);
}

export function tallyTopics(questions: { topic: string; right: boolean }[]): QuizResult["topics"] {
  const out: QuizResult["topics"] = {};
  for (const q of questions) {
    const name = q.topic.trim() === "" ? "General" : q.topic.trim().slice(0, 40);
    const t = out[name] ?? { right: 0, total: 0 };
    t.total += 1;
    if (q.right) t.right += 1;
    out[name] = t;
  }
  return out;
}
