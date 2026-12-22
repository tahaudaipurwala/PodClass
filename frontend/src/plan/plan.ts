export type TaskKind = "study" | "review" | "practise";

export interface PlanLesson {
  id: string;
  title: string;
  /** Minutes the lesson takes to study; the planner never uses less than 5. */
  minutes: number;
}
export interface PlanTask {
  id: string;
  kind: TaskKind;
  lessonId: string;
  title: string;
  minutes: number;
}
export interface PlanDay {
  date: string;
  tasks: PlanTask[];
  minutes: number;
}
export interface Plan {
  examDate: string;
  minutesPerDay: number;
  days: PlanDay[];
  /** Tasks that did not fit before the exam; they are listed, never silently dropped. */
  unplaced: PlanTask[];
  /** Minutes per day that would fit everything, when the chosen amount does not. */
  neededPerDay: number | null;
}

const REVIEW_GAPS = [1, 3, 7];
const REVIEW_MINUTES = 8;
const PRACTISE_MINUTES = 15;
const DAY_MS = 86_400_000;
export const MAX_DAYS = 366;

const parseDay = (s: string): number => Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)));
export const formatDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
export const isDay = (s: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(s) && formatDay(parseDay(s)) === s;
/** Today in the person's own time zone as YYYY-MM-DD. */
export function localToday(now: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

/**
 * Spreads study, spaced review (1, 3 and 7 days after studying) and practice (the last three days) over the days
 * from today up to the day BEFORE the exam. Order of importance when time is short: study, then practice, then reviews.
 */
export function makePlan(lessons: PlanLesson[], examDate: string, minutesPerDay: number, today: string): Plan {
  if (!isDay(examDate) || !isDay(today)) throw new Error("Choose a valid exam date.");
  const dayCount = Math.round((parseDay(examDate) - parseDay(today)) / DAY_MS);
  if (dayCount < 1) throw new Error("The exam date must be after today.");
  if (dayCount > MAX_DAYS) throw new Error(`Plan at most ${MAX_DAYS} days ahead.`);
  if (!Number.isFinite(minutesPerDay) || minutesPerDay < 10 || minutesPerDay > 600) throw new Error("Choose between 10 and 600 minutes a day.");
  if (lessons.length === 0) throw new Error("Choose at least one lesson.");

  const start = parseDay(today);
  const days: PlanDay[] = Array.from({ length: dayCount }, (_, i) => ({ date: formatDay(start + i * DAY_MS), tasks: [], minutes: 0 }));
  const unplaced: PlanTask[] = [];

  // A task goes on the first day from `earliest` with room; an empty day always takes one task even if it is long.
  const place = (task: PlanTask, earliest: number): number => {
    for (let d = Math.max(0, earliest); d < dayCount; d++) {
      const day = days[d]!;
      if (day.minutes + task.minutes <= minutesPerDay || day.tasks.length === 0) {
        day.tasks.push(task);
        day.minutes += task.minutes;
        return d;
      }
    }
    unplaced.push(task);
    return -1;
  };

  const studyDay = new Map<string, number>();
  for (const l of lessons) {
    const d = place({ id: `study:${l.id}`, kind: "study", lessonId: l.id, title: l.title, minutes: Math.max(5, Math.round(l.minutes)) }, 0);
    studyDay.set(l.id, d);
  }
  for (const l of lessons) {
    const base = studyDay.get(l.id) ?? -1;
    if (base < 0) continue;
    place({ id: `practise:${l.id}`, kind: "practise", lessonId: l.id, title: l.title, minutes: PRACTISE_MINUTES }, Math.max(base + 1, dayCount - 3));
  }
  for (const l of lessons) {
    const base = studyDay.get(l.id) ?? -1;
    if (base < 0) continue;
    REVIEW_GAPS.forEach((gap, n) => {
      if (base + gap >= dayCount) return;
      place({ id: `review:${l.id}:${n + 1}`, kind: "review", lessonId: l.id, title: l.title, minutes: REVIEW_MINUTES }, base + gap);
    });
  }
  // Inside a day: study first, then practice, then reviews.
  const rank: Record<TaskKind, number> = { study: 0, practise: 1, review: 2 };
  for (const day of days) day.tasks.sort((a, b) => rank[a.kind] - rank[b.kind]);

  let neededPerDay: number | null = null;
  if (unplaced.length > 0) {
    const total = days.reduce((s, d) => s + d.minutes, 0) + unplaced.reduce((s, t) => s + t.minutes, 0);
    neededPerDay = Math.ceil(total / dayCount / 5) * 5;
  }
  return { examDate, minutesPerDay, days, unplaced, neededPerDay };
}

export const taskVerb: Record<TaskKind, string> = { study: "Study", review: "Review", practise: "Practise (viva and questions)" };
