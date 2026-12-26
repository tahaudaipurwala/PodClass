import { ProgressRing } from "../ui/ProgressRing";
import { useEffect, useMemo, useState } from "react";
import type { ApiClient } from "../api/client";
import type { LessonSummary } from "../api/types";
import { lessonHash, practiceHash } from "../router";
import { localToday, makePlan, taskVerb, type PlanTask } from "../plan/plan";
import { loadPlan, savePlan, type SavedPlan } from "../plan/storage";

type Api = Pick<ApiClient, "listLessons">;

const minutesFor = (l: LessonSummary): number => Math.max(10, l.segment_count * 5);

function taskLink(t: PlanTask): string {
  return t.kind === "practise" ? practiceHash(t.lessonId) : lessonHash(t.lessonId);
}

/** An exam date, minutes a day and some lessons give a day-by-day plan with spaced review. Kept only in this browser. */
export function PlanPage({ api, today = localToday(), initial = loadPlan(), save = savePlan }: {
  api: Api;
  today?: string;
  initial?: SavedPlan | null;
  save?: (p: SavedPlan | null) => void;
}) {
  const [lessons, setLessons] = useState<LessonSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<SavedPlan | null>(initial);
  const [examDate, setExamDate] = useState(initial?.examDate ?? "");
  const [minutes, setMinutes] = useState(String(initial?.minutesPerDay ?? 45));
  const [chosen, setChosen] = useState<Set<string>>(new Set(initial?.lessons.map((l) => l.id) ?? []));
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    api.listLessons(100, 0).then(
      (l) => live && setLessons(l.filter((x) => x.status === "completed")),
      () => live && setError("Could not load your lessons."),
    );
    return () => {
      live = false;
    };
  }, [api]);

  const planResult = useMemo(() => {
    if (!saved) return null;
    try {
      if (today >= saved.examDate) return { plan: null, problem: "The exam date has passed." };
      // Counted from the day the plan was made, so a review stays on its day instead of sliding forward every morning.
      return { plan: makePlan(saved.lessons, saved.examDate, saved.minutesPerDay, saved.createdOn), problem: null };
    } catch (e) {
      return { plan: null, problem: e instanceof Error ? e.message : "The plan could not be made." };
    }
  }, [saved, today]);

  function make() {
    setFormError(null);
    const picked = (lessons ?? []).filter((l) => chosen.has(l.id)).map((l) => ({ id: l.id, title: l.title, minutes: minutesFor(l) }));
    const next: SavedPlan = { examDate, minutesPerDay: Number(minutes), lessons: picked, createdOn: today, done: [] };
    try {
      makePlan(next.lessons, next.examDate, next.minutesPerDay, today);
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "The plan could not be made.");
      return;
    }
    // Keep the ticks of tasks that still exist after a re-plan.
    next.done = (saved?.done ?? []).filter((id) => picked.some((p) => id.includes(p.id)));
    setSaved(next);
    save(next);
  }
  function tick(id: string, on: boolean) {
    if (!saved) return;
    const done = on ? [...new Set([...saved.done, id])] : saved.done.filter((d) => d !== id);
    const next = { ...saved, done };
    setSaved(next);
    save(next);
  }
  function clear() {
    setSaved(null);
    save(null);
  }

  const plan = planResult?.plan ?? null;
  const doneSet = new Set(saved?.done ?? []);
  const todayDay = plan?.days.find((d) => d.date === today) ?? null;
  const overdue = plan ? plan.days.filter((d) => d.date < today).flatMap((d) => d.tasks).filter((t) => !doneSet.has(t.id)) : [];
  const total = plan ? plan.days.reduce((n, d) => n + d.tasks.length, 0) : 0;
  const finished = plan ? plan.days.reduce((n, d) => n + d.tasks.filter((t) => doneSet.has(t.id)).length, 0) : 0;

  return (
    <section>
      <h1>Study planner</h1>
      <p className="muted">
        Pick the lessons for your exam, the date and how long you can study each day. The plan studies each lesson once, then revisits it
        1, 3 and 7 days later (spaced review) and leaves viva practice for the last three days. It lives only in this browser.
      </p>
      {error && <p role="alert">{error}</p>}
      <div className="card">
        <label htmlFor="plan-date">Exam date</label>
        <input id="plan-date" type="date" value={examDate} min={today} onChange={(e) => setExamDate(e.target.value)} />
        <label htmlFor="plan-min">Minutes you can study each day</label>
        <input id="plan-min" type="number" min={10} max={600} step={5} value={minutes} onChange={(e) => setMinutes(e.target.value)} />
        <fieldset>
          <legend>Lessons for this exam</legend>
          {lessons === null && !error && <p role="status">Loading your lessons…</p>}
          {lessons?.length === 0 && <p>You have no finished lessons yet. Make one first.</p>}
          {lessons?.map((l) => (
            <label key={l.id} className="check">
              <input
                type="checkbox"
                checked={chosen.has(l.id)}
                onChange={(e) => setChosen((c) => { const n = new Set(c); if (e.target.checked) n.add(l.id); else n.delete(l.id); return n; })}
              />{" "}
              {l.title} <span className="muted">(about {minutesFor(l)} min)</span>
            </label>
          ))}
        </fieldset>
        {formError && <p role="alert">{formError}</p>}
        <button type="button" className="primary" onClick={make}>{saved ? "Make the plan again" : "Make my plan"}</button>
        {saved && <button type="button" onClick={clear}>Delete the plan</button>}
      </div>

      {planResult?.problem && <p role="alert">{planResult.problem} Choose a new date and make the plan again.</p>}
      {plan && saved && (
        <>
          <div className="rings">
            <ProgressRing value={total > 0 ? finished / total : 0} display={`${total > 0 ? Math.round((finished / total) * 100) : 0}%`} label="ready" />
            <div className="day-strip" aria-hidden="true">
              {plan.days.map((d) => {
                const all = d.tasks.length > 0 && d.tasks.every((t) => doneSet.has(t.id));
                return <span key={d.date} className={`day-dot${all ? " is-done" : ""}${d.date === today ? " is-today" : ""}${d.tasks.length === 0 ? " is-rest" : ""}`} title={d.date} />;
              })}
            </div>
          </div>
          <h2>Today</h2>
          <p role="status">{finished} of {total} tasks done. Exam on {plan.examDate}.</p>
          {todayDay === null || todayDay.tasks.length === 0 ? <p>Nothing planned for today.</p> : <TaskList tasks={todayDay.tasks} done={doneSet} onTick={tick} />}
          {overdue.length > 0 && (
            <>
              <h3>Not done yet from earlier days</h3>
              <TaskList tasks={overdue} done={doneSet} onTick={tick} />
            </>
          )}
          {plan.unplaced.length > 0 && (
            <div role="alert" className="card">
              <p><strong>Not everything fits.</strong> {plan.unplaced.length} task{plan.unplaced.length === 1 ? "" : "s"} did not fit before the exam
                at {plan.minutesPerDay} minutes a day. About {plan.neededPerDay} minutes a day would fit all of it. Left out:</p>
              <ul>{plan.unplaced.map((t) => <li key={t.id}>{taskVerb[t.kind]}: {t.title}</li>)}</ul>
            </div>
          )}
          <h2>Every day</h2>
          {plan.days.map((d) => (
            <section key={d.date}>
              <h3>{d.date}{d.date === today ? " (today)" : ""} <span className="muted">{d.minutes} min</span></h3>
              {d.tasks.length === 0 ? <p className="muted">Rest day.</p> : <TaskList tasks={d.tasks} done={doneSet} onTick={tick} />}
            </section>
          ))}
        </>
      )}
    </section>
  );
}

function TaskList({ tasks, done, onTick }: { tasks: PlanTask[]; done: Set<string>; onTick: (id: string, on: boolean) => void }) {
  return (
    <ul className="plain-list">
      {tasks.map((t) => (
        <li key={t.id}>
          <label>
            <input type="checkbox" checked={done.has(t.id)} onChange={(e) => onTick(t.id, e.target.checked)} /> {taskVerb[t.kind]}:{" "}
          </label>
          <a href={taskLink(t)}>{t.title}</a> <span className="muted">{t.minutes} min</span>
        </li>
      ))}
    </ul>
  );
}
