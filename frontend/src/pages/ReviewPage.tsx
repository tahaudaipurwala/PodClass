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

  const load = useCallback(async () => {
    try {
      const [due, summary, recent] = await Promise.all([api.getDueCards(10), api.getMastery(), api.listLessons(20)]);
      setCards(due);
      setMastery(summary);
      setLessons(recent.filter((l) => l.status === "completed"));
      setShown(false);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load your review cards.");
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
      {mastery !== null && (
        <p role="status">
          {mastery.total} cards, <strong>{mastery.due} due now</strong>, {mastery.mastered} well known (average {Math.round(mastery.averagePKnown * 100)}% known).
        </p>
      )}
      {card !== undefined ? (
        <div className="review-card" aria-live="polite">
          <p className="muted">{card.lessonTitle || "Untitled lesson"}</p>
          <h2>{card.front}</h2>
          {shown ? (
            <>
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
            <button type="button" onClick={() => setShown(true)}>
              Show the answer
            </button>
          )}
        </div>
      ) : (
        mastery !== null && <p>Nothing is due. Make cards from a lesson below, or come back later.</p>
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
        <p className="muted">Finish a lesson first.</p>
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
