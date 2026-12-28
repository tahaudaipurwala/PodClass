import { ProgressRing } from "../ui/ProgressRing";
import { useCallback, useEffect, useState } from "react";
import type { ApiClient } from "../api/client";
import { lessonHash } from "../router";
import type { LessonSummary, MasterySummary, ReviewCard, ReviewGrade } from "../api/types";

type ReviewApi = Pick<ApiClient, "getDueCards" | "gradeCard" | "getMastery" | "makeReviewCards" | "listLessons" | "makeRevisionEpisode">;

const GRADES: { grade: ReviewGrade; label: string; hint: string }[] = [
  { grade: "again", label: "Again", hint: "I forgot (back in 10 minutes)" },
  { grade: "hard", label: "Hard", hint: "I barely remembered" },
  { grade: "good", label: "Good", hint: "I remembered" },
  { grade: "easy", label: "Easy", hint: "Too easy" },
];

/** Spaced review: cards made from your own lessons come back when you are about to forget them. */
export function ReviewPage({ api }: { api: ReviewApi }) {
  const [cards, setCards] = useState<ReviewCard[]>([]);
  const [mastery, setMastery] = useState<MasterySummary | null>(null);
  const [lessons, setLessons] = useState<LessonSummary[]>([]);
  const [shown, setShown] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState("");
  const [reviewed, setReviewed] = useState(0);

  const load = useCallback(async () => {
    try {
      const [due, summary, recent] = await Promise.all([api.getDueCards(10), api.getMastery(), api.listLessons(20)]);
      setCards(due);
      setMastery(summary);
      setLessons(recent.filter((l) => l.status === "completed"));
      setShown(false);
      setError(null);
    } catch (e) {
      const m = e instanceof Error ? e.message : "";
      setError(m !== "" && !/no such route/i.test(m) ? m : "Review cards are not available on this server yet. Update and restart the backend, then try again.");
    }
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);

  async function grade(g: ReviewGrade) {
    const card = cards[0];
    if (card === undefined || busy) return;
    setBusy(true);
    try {
      await api.gradeCard(card.id, g);
      setReviewed((n) => n + 1);
      setAttempt("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save your answer.");
    } finally {
      setBusy(false);
    }
  }

  async function revise() {
    setBusy(true);
    try {
      window.location.hash = lessonHash(await api.makeRevisionEpisode());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not make the revision episode.");
      setBusy(false);
    }
  }

  async function makeCards(lesson: LessonSummary) {
    setBusy(true);
    try {
      const r = await api.makeReviewCards(lesson.id);
      setNote(r.added > 0 ? `Added ${r.added} cards from "${lesson.title || "Untitled lesson"}".` : "That lesson already has its cards.");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not make cards.");
    } finally {
      setBusy(false);
    }
  }

  const card = cards[0];

  // Keyboard: Space/Enter reveals the answer (when not typing), 1-4 grade it.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      if (t !== null && (t.tagName === "TEXTAREA" || t.tagName === "INPUT" || t.tagName === "BUTTON")) return;
      if (card === undefined || busy) return;
      if (!shown && (e.key === " " || e.key === "Enter")) {
        e.preventDefault();
        setShown(true);
      } else if (shown && e.key >= "1" && e.key <= "4") {
        void grade(GRADES[Number(e.key) - 1]!.grade);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card, shown, busy]);

  return (
    <section className="card">
      <h1>Review</h1>
      <p className="muted">
        Cards are made from your own lessons. Try to recall the answer first, then check it and say how it went. The better you remember, the longer
        until the card returns. The "known" percentage is a simple estimate, not a test score.
      </p>
      {error !== null && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {mastery !== null && mastery.total > 0 && (
        <div className="rings">
          <ProgressRing value={mastery.mastered / mastery.total} display={`${Math.round((mastery.mastered / mastery.total) * 100)}%`} label="mastered" />
          <ProgressRing value={mastery.due / mastery.total} display={String(mastery.due)} label="waiting" />
          <ProgressRing value={mastery.averagePKnown} display={`${Math.round(mastery.averagePKnown * 100)}%`} label="average" />
        </div>
      )}
      {mastery !== null && (
        <p role="status">
          {mastery.total} cards, <strong>{mastery.due} due now</strong>, {mastery.mastered} well known (average {Math.round(mastery.averagePKnown * 100)}% known).
        </p>
      )}
      {card !== undefined ? (
        <div className="review-card" aria-live="polite">
          <p className="muted">
            Card {reviewed + 1} of {reviewed + (mastery?.due ?? cards.length)} today · from "{card.lessonTitle || "Untitled lesson"}"
          </p>
          <h2>{card.front}</h2>
          {shown ? (
            <>
              {attempt.trim() !== "" && (
                <p className="muted">
                  You wrote: <em>{attempt}</em>
                </p>
              )}
              <p className="review-back">{card.back}</p>
              <div role="group" aria-label="How did it go?">
                {GRADES.map((g) => (
                  <button key={g.grade} type="button" disabled={busy} title={g.hint} onClick={() => void grade(g.grade)}>
                    {g.label}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <label>
                Your answer (optional, it stays on this screen)
                <textarea rows={2} value={attempt} onChange={(e) => setAttempt(e.target.value)} />
              </label>
              <button type="button" onClick={() => setShown(true)}>
                Show the answer
              </button>
              <p className="muted">Shortcut: press Space to reveal, then 1 Again, 2 Hard, 3 Good, 4 Easy.</p>
            </>
          )}
        </div>
      ) : (
        mastery !== null && (
          <p>
            {reviewed > 0 ? `All done: you reviewed ${reviewed} card${reviewed === 1 ? "" : "s"} this session. ` : ""}
            Nothing is due. Make cards from a lesson below, or come back later.
          </p>
        )
      )}
      {mastery !== null && mastery.due > 0 && (
        <p>
          <button type="button" disabled={busy} onClick={() => void revise()}>
            Listen to a 3 minute revision of what is due
          </button>
        </p>
      )}
      <h2>Make cards from a lesson</h2>
      {note !== null && <p role="status">{note}</p>}
      {lessons.length === 0 ? (
        <p className="muted">
          No finished lesson yet. Review cards are made from lessons that completed: <a href="#/">make a lesson</a>, wait until it says ready, then come back here.
        </p>
      ) : (
        <ul className="status-list">
          {lessons.map((l) => (
            <li key={l.id} className="status-row">
              {l.title || "Untitled lesson"}{" "}
              <button type="button" disabled={busy} onClick={() => void makeCards(l)}>
                Make cards
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
