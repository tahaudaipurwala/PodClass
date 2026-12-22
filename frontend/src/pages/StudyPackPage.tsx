import { useEffect, useState } from "react";
import type { ApiClient } from "../api/client";
import { saveBlob } from "../export/PodcastExport";
import { buildPack, packFileName, type StudyPack } from "../pack/buildPack";
import { lessonHash } from "../router";

type Api = Pick<ApiClient, "getLesson" | "getConceptMap" | "makeReviewCards" | "getDueCards">;

/**
 * A revision pack made from a finished lesson: its parts, how the ideas connect, and its review questions.
 * "Refresh" builds it again from the lesson and cards as they are now. PDF = the browser's own print (every script
 * and right-to-left text print correctly); PowerPoint = a .pptx made in the browser.
 */
export function StudyPackPage({
  api,
  lessonId,
  save = saveBlob,
  print = () => window.print(),
}: {
  api: Api;
  lessonId: string;
  save?: (blob: Blob, name: string) => void;
  print?: () => void;
}) {
  const [pack, setPack] = useState<StudyPack | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);

  async function build(refreshMap: boolean) {
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      const lesson = await api.getLesson(lessonId);
      if (lesson.status !== "completed") throw new Error("The lesson is not finished yet.");
      const missing: string[] = [];
      let map = null;
      try {
        map = await api.getConceptMap(lessonId, refreshMap);
      } catch {
        missing.push("the concept map");
      }
      let cards: Awaited<ReturnType<Api["getDueCards"]>> = [];
      try {
        await api.makeReviewCards(lessonId);
        cards = await api.getDueCards(200);
      } catch {
        missing.push("the review questions");
      }
      const made = buildPack(lesson, map, cards);
      if (made.cards.length === 0 && !missing.includes("the review questions")) missing.push("this lesson's review questions (only questions that are due today can be listed)");
      setPack(made);
      if (missing.length > 0) setNote(`This pack is missing ${missing.join(" and ")}: it could not be made just now.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not make the study pack.");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void build(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lessonId]);

  async function pptx() {
    if (!pack) return;
    setError(null);
    setBusy(true);
    try {
      const { makePptx } = await import("../pack/makePptx");
      const bytes = await makePptx(pack);
      save(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.presentationml.presentation" }), `${packFileName(pack)}.pptx`);
    } catch {
      setError("The PowerPoint file could not be made.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="study-pack">
      <h1>Study pack</h1>
      <p className="no-print"><a href={lessonHash(lessonId)}>Back to the lesson</a></p>
      {busy && <p role="status">Preparing…</p>}
      {error && <p role="alert">{error}</p>}
      {note && <p role="status">{note}<span className="no-print"> Press Refresh to try again.</span></p>}
      {pack && (
        <>
          <div className="row no-print">
            <button type="button" className="primary" disabled={busy} onClick={print}>Save as PDF (print)</button>
            <button type="button" disabled={busy} onClick={() => void pptx()}>Download PowerPoint</button>
            <button type="button" disabled={busy} onClick={() => void build(true)}>Refresh</button>
          </div>
          <p className="muted no-print">
            Refresh builds the pack again from the lesson, a new concept map and your review questions as they are now. In the print window, choose
            “Save as PDF”.
          </p>
          <article>
            <h2>{pack.title}</h2>
            <p className="muted">Made {new Date(pack.madeAt).toLocaleDateString()}. The concept map and questions are written by an AI: check them.</p>
            {pack.sections.map((s) => (
              <section key={s.heading}>
                <h3>{s.heading}</h3>
                <p>{s.text}</p>
              </section>
            ))}
            {pack.links.length > 0 && (
              <section>
                <h3>How the ideas connect</h3>
                <ul>{pack.links.map((l) => <li key={l}>{l}</li>)}</ul>
              </section>
            )}
            {pack.cards.length > 0 && (
              <section>
                <h3>Questions to test yourself</h3>
                <ol>
                  {pack.cards.map((c, i) => (
                    <li key={i}>
                      <strong>{c.front}</strong>
                      <br />
                      <span>{c.back}</span>
                    </li>
                  ))}
                </ol>
              </section>
            )}
          </article>
        </>
      )}
    </section>
  );
}
