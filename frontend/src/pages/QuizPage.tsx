import { useEffect, useRef, useState } from "react";
import type { ApiClient } from "../api/client";
import type { Quiz } from "../api/types";
import { lessonHash } from "../router";
import { addResult, loadHistory, tallyTopics, weakTopics, type QuizResult } from "../quiz/history";

type Api = Pick<ApiClient, "startQuiz" | "answerQuiz">;
const LIMITS = [0, 20, 45, 90];
const message = (e: unknown) => (e instanceof Error ? e.message : "That did not work.");

/** Multiple-choice quiz from a lesson: optional time per question, marked by the server, scores kept in this browser. */
export function QuizPage({ api, lessonId, now = () => Date.now(), saveResult = addResult, history = loadHistory }: {
  api: Api;
  lessonId: string;
  now?: () => number;
  saveResult?: (r: QuizResult) => QuizResult[];
  history?: () => QuizResult[];
}) {
  const [count, setCount] = useState(5);
  const [limit, setLimit] = useState(0);
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [left, setLeft] = useState(0);
  const startedAt = useRef(0);
  const saved = useRef<string | null>(null);
  const [past, setPast] = useState<QuizResult[]>(() => history());
  const [seconds, setSeconds] = useState(0);

  const current = quiz?.questions.find((q) => !q.answered) ?? null;
  const shown = quiz?.questions.filter((q) => q.answered).at(-1) ?? null;

  async function start() {
    setBusy(true);
    setError(null);
    try {
      const q = await api.startQuiz(lessonId, count);
      setQuiz(q);
      setPicked(null);
      saved.current = null;
      startedAt.current = now();
      setLeft(limit);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  async function send(choice: number) {
    if (!quiz || !current || busy) return;
    setBusy(true);
    setError(null);
    try {
      const next = await api.answerQuiz(quiz.id, current.index, choice);
      setQuiz(next);
      setPicked(null);
      if (next.finished && saved.current !== next.id) {
        saved.current = next.id;
        const secs = Math.round((now() - startedAt.current) / 1000);
        setSeconds(secs);
        setPast(saveResult({ lessonId, title: next.title, at: now(), score: next.score, total: next.questions.length, seconds: secs,
          topics: tallyTopics(next.questions) }));
      }
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  // The clock for the question on screen: it only counts down here; running out is handled below, once.
  useEffect(() => {
    if (!quiz || !current || limit === 0) return;
    setLeft(limit);
    const timer = window.setInterval(() => setLeft((l) => Math.max(0, l - 1)), 1000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quiz?.id, current?.index, limit]);
  // Out of time counts as skipped. If sending fails, the person can press Skip or Check; the clock stays at 0.
  const outOfTime = quiz !== null && current !== null && limit > 0 && left === 0;
  const timedOutFor = useRef<string | null>(null);
  useEffect(() => {
    if (!outOfTime || !quiz || !current) return;
    const key = `${quiz.id}:${current.index}`;
    if (timedOutFor.current === key) return;
    timedOutFor.current = key;
    void send(-1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outOfTime, quiz?.id, current?.index]);

  const weak = weakTopics(past);
  const lessonPast = past.filter((r) => r.lessonId === lessonId).slice(-5).reverse();

  return (
    <section>
      <h1>Quiz</h1>
      <p><a href={lessonHash(lessonId)}>Back to the lesson</a></p>
      {error && <p role="alert">{error}</p>}
      {quiz === null && (
        <div className="card">
          <label htmlFor="quiz-count">How many questions?</label>
          <select id="quiz-count" value={count} onChange={(e) => setCount(Number(e.target.value))}>
            {[3, 5, 8, 10].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
          <label htmlFor="quiz-limit">Time for each question</label>
          <select id="quiz-limit" value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
            {LIMITS.map((n) => <option key={n} value={n}>{n === 0 ? "No time limit" : `${n} seconds`}</option>)}
          </select>
          <button type="button" className="primary" onClick={() => void start()} disabled={busy}>{busy ? "Writing questions…" : "Start the quiz"}</button>
          <p className="muted">The AI writes the questions and the options from the lesson, so a question can be unclear: say so to yourself and move on. Marking is exact.</p>
        </div>
      )}
      {quiz !== null && current !== null && (
        <form onSubmit={(e) => { e.preventDefault(); if (picked !== null) void send(picked); }}>
          <fieldset>
            <legend>Question {current.index + 1} of {quiz.questions.length}</legend>
            <p><strong>{current.question}</strong></p>
            {limit > 0 && <p role="timer" aria-label="Time left">{left} s left</p>}
            {current.options.map((o, i) => (
              <label key={i} className="check">
                <input type="radio" name="choice" checked={picked === i} onChange={() => setPicked(i)} disabled={busy} /> {o}
              </label>
            ))}
          </fieldset>
          <button type="submit" className="primary" disabled={picked === null || busy}>Check my answer</button>
          <button type="button" onClick={() => void send(-1)} disabled={busy}>Skip</button>
        </form>
      )}
      {quiz !== null && shown !== null && (
        <div className="card" role="status">
          <p>
            {shown.choice === -1 ? "Skipped or out of time. " : shown.right ? "Right. " : "Not quite. "}
            The answer: <strong>{shown.options[shown.correct]}</strong>
          </p>
          {shown.explanation && <p>{shown.explanation}</p>}
        </div>
      )}
      {quiz?.finished && (
        <div className="card">
          <h2>Your score: {quiz.score} of {quiz.questions.length}</h2>
          <p>Time: {Math.floor(seconds / 60)} min {seconds % 60} s</p>
          <ul>
            {quiz.questions.map((q) => (
              <li key={q.index}>{q.right ? "Right" : "Wrong"} · {q.topic}: {q.question}</li>
            ))}
          </ul>
          <button type="button" className="primary" onClick={() => { setQuiz(null); setPicked(null); }}>Another quiz</button>
        </div>
      )}
      {(weak.length > 0 || lessonPast.length > 0) && (
        <section>
          <h2>Your progress</h2>
          {weak.length > 0 && (
            <>
              <h3>Topics to revisit</h3>
              <ul>{weak.slice(0, 8).map((t) => <li key={t.topic}>{t.topic}: {t.right} of {t.total} right</li>)}</ul>
            </>
          )}
          {lessonPast.length > 0 && (
            <>
              <h3>Earlier quizzes on this lesson</h3>
              <ul>{lessonPast.map((r) => <li key={r.at}>{new Date(r.at).toLocaleDateString()}: {r.score} of {r.total}</li>)}</ul>
            </>
          )}
          <p className="muted">Kept only in this browser.</p>
        </section>
      )}
    </section>
  );
}
