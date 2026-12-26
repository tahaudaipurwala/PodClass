import { StudioBlueprint } from "../ui/StudioBlueprint";
import { Loading } from "../ui/Skeleton";
import { LanguageSelect } from "../voice/LanguageSelect";
import { useLanguages } from "../voice/languages";
import { useEffect, useId, useMemo, useState, type FormEvent } from "react";
import { ApiError, type ApiClient } from "../api/client";
import { MAX_SESSION_MINUTES, MIN_SESSION_MINUTES, type Bookmark, type Progress, type Session, type SessionPart } from "../api/types";
import { PlayerBar, formatTime } from "../player/PlayerBar";
import { usePlayer, type AudioFactory } from "../player/usePlayer";
import { libraryHash } from "../router";
import { flattenSegments, isActive, isSettled, playlistIndex, splitIndex, useSession } from "../session/useSession";
import { positionOf, useListeningProgress } from "../session/useListeningProgress";
import { MAX_NOTES_CHARACTERS, countCharacters } from "./InputPage";

export const MAX_SESSION_NOTES_CHARACTERS = 20_000;

export function sessionMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === "network") return "Cannot reach the PodClass server. Is it running?";
    if (error.code === "rate_limited") return "The server is busy. Please wait a few seconds and try again.";
    return error.message;
  }
  return "Something went wrong. Please try again.";
}

// ---- starting a session ------------------------------------------------------------------

export function SessionStartPage({ api, onCreated }: { api: ApiClient; onCreated: (id: string) => void }) {
  const [notes, setNotes] = useState("");
  const [language, setLanguage] = useState<string>("en");
  const { languages } = useLanguages(api);
  const [minutes, setMinutes] = useState(20);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ids = { notes: useId(), language: useId(), minutes: useId(), count: useId() };

  const characters = countCharacters(notes);
  const tooLong = characters > Math.min(MAX_NOTES_CHARACTERS, MAX_SESSION_NOTES_CHARACTERS);
  const minutesOk = Number.isInteger(minutes) && minutes >= MIN_SESSION_MINUTES && minutes <= MAX_SESSION_MINUTES;
  const canSubmit = characters > 0 && !tooLong && minutesOk && !busy;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    try {
      const created = await api.createSession({ notes: notes.trim(), language, minutes });
      onCreated(created.id);
    } catch (e) {
      setError(sessionMessage(e));
      setBusy(false);
    }
  }

  return (
    <div className="studio-split">
    <form className="card input-form" onSubmit={(e) => void submit(e)} aria-busy={busy}>
      <h1>A long listening session</h1>
      <p className="muted">
        PodClass plans an outline and then writes and voices it part by part. You can start listening when the first part is
        ready; the next one is made while you listen.
      </p>
      <label htmlFor={ids.notes}>Notes for the session</label>
      <textarea
        id={ids.notes}
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        rows={10}
        placeholder="Paste everything the session should cover..."
        aria-describedby={ids.count}
        aria-invalid={tooLong}
        disabled={busy}
      />
      <p id={ids.count} className={tooLong ? "error" : "muted"}>
        {characters.toLocaleString("en-US")} / {MAX_SESSION_NOTES_CHARACTERS.toLocaleString("en-US")} characters
        {tooLong ? " — too long; please shorten it" : ""}
      </p>
      <div className="row">
        <div>
          <label htmlFor={ids.language}>Language</label>
          <LanguageSelect id={ids.language} value={language} languages={languages} onChange={setLanguage} disabled={busy} />
        </div>
        <div>
          <label htmlFor={ids.minutes}>Length (minutes)</label>
          <input
            id={ids.minutes}
            type="number"
            min={MIN_SESSION_MINUTES}
            max={MAX_SESSION_MINUTES}
            value={Number.isNaN(minutes) ? "" : minutes}
            onChange={(e) => setMinutes(e.target.value === "" ? Number.NaN : Number(e.target.value))}
            aria-invalid={!minutesOk}
            disabled={busy}
          />
        </div>
      </div>
      {!minutesOk && (
        <p className="error">
          Choose a whole number from {MIN_SESSION_MINUTES} to {MAX_SESSION_MINUTES} minutes.
        </p>
      )}
      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="actions">
        <button className="primary" type="submit" disabled={!canSubmit}>
          {busy ? "Starting…" : "Plan my session"}
        </button>
        <a href={libraryHash}>Open the library</a>
      </div>
    </form>
      <StudioBlueprint
        title="Session blueprint"
        minutes={minutes}
        notesCharacters={characters}
        steps={["The session is planned from your notes", "The first part is voiced; the next is made while you listen", "Your place is saved, so you can stop and continue"]}
      />
    </div>
  );
}

// ---- listening to a session --------------------------------------------------------------

const PART_TEXT: Record<SessionPart["status"], string> = {
  pending: "Waiting its turn",
  generating: "Being written…",
  ready: "Ready",
  failed: "Could not be written",
};

const SESSION_TEXT: Record<Session["status"], string> = {
  planning: "Planning the outline…",
  running: "Writing the parts…",
  completed: "All parts are ready",
  failed: "Stopped with a problem",
  cancelled: "Stopped",
};

export interface SessionPageProps {
  api: ApiClient;
  sessionId: string;
  onGone: () => void;
  createAudio?: AudioFactory;
  pollMs?: number;
}

export function SessionPage({ api, sessionId, onGone, createAudio, pollMs }: SessionPageProps) {
  const { session, lessons, loadError, notFound, refresh } = useSession(api, sessionId, pollMs);
  const segments = useMemo(() => flattenSegments(lessons), [lessons]);
  const { state, controller } = usePlayer(api, segments, isSettled(session), createAudio);
  useListeningProgress(api, "session", sessionId, state, session !== null);

  const [saved, setSaved] = useState<Progress | null>(null);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [note, setNote] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const noteId = useId();

  useEffect(() => {
    const abort = new AbortController();
    api.getProgress("session", sessionId, abort.signal).then(setSaved).catch(() => undefined);
    api.listBookmarks("session", sessionId, abort.signal).then(setBookmarks).catch(() => undefined);
    return () => abort.abort();
  }, [api, sessionId]);

  useEffect(() => {
    if (notFound) onGone();
  }, [notFound, onGone]);

  if (notFound) return null;
  if (session === null) {
    return (
      <section className="card" aria-busy={loadError === null}>
        {loadError !== null ? (
          <p className="error" role="alert">
            {loadError}
          </p>
        ) : (
          <Loading label="Loading the session…" />
        )}
      </section>
    );
  }

  const here = positionOf(state);
  const resume =
    saved !== null && !saved.completed && state.status === "idle"
      ? { part: playlistIndex(saved.part, saved.segment), seconds: saved.offset_ms / 1000, label: `Continue from part ${saved.part + 1}` }
      : null;
  const canResume = session.status === "failed" || session.status === "cancelled";

  async function act(run: () => Promise<void>) {
    setActionError(null);
    try {
      await run();
      refresh();
    } catch (e) {
      setActionError(sessionMessage(e));
    }
  }

  async function addBookmark() {
    if (here === null) return;
    setActionError(null);
    try {
      const made = await api.createBookmark("session", sessionId, here, note.trim());
      setBookmarks((list) => [...list, made]);
      setNote("");
    } catch (e) {
      setActionError(sessionMessage(e));
    }
  }

  function jump(place: { part: number; segment: number; offset_ms: number }) {
    api.setSessionPosition(sessionId, place.part).catch(() => undefined);
    controller.start(playlistIndex(place.part, place.segment), place.offset_ms / 1000);
  }

  const playingPart = state.currentIndex === null ? null : splitIndex(state.currentIndex).part;
  const readyCount = session.parts.filter((p) => p.status === "ready").length;

  return (
    <div className="session">
      <section className="card">
        <h1>{session.title !== "" ? session.title : "Your listening session"}</h1>
        <p role="status" aria-label="Session status">
          {SESSION_TEXT[session.status]}
          {session.parts.length > 0 && ` · ${readyCount} of ${session.parts.length} parts ready`}
          {session.planned_minutes > 0 && ` · about ${session.planned_minutes} minutes`}
        </p>
        {session.error !== null && (
          <p className="error" role="alert">
            {session.error.message}
          </p>
        )}
        {loadError !== null && (
          <p className="error" role="alert">
            {loadError}
          </p>
        )}
        {actionError !== null && (
          <p className="error" role="alert">
            {actionError}
          </p>
        )}
        <div className="actions">
          {isActive(session) && (
            <button onClick={() => void act(() => api.cancelSession(sessionId))}>Stop writing</button>
          )}
          {canResume && session.parts.length > 0 && (
            <button className="primary" onClick={() => void act(() => api.resumeSession(sessionId))}>
              Write the missing parts
            </button>
          )}
          <a href={libraryHash}>Library</a>
        </div>
      </section>

      {session.parts.length > 0 && (
        <section className="card" aria-label="Parts">
          <h2>Parts</h2>
          <ol className="parts">
            {session.parts.map((part) => {
              const playable = lessons.has(part.index);
              return (
                <li key={part.index} aria-current={playingPart === part.index ? "true" : undefined}>
                  <strong>{part.title}</strong> <span className="muted">· {part.minutes} min · {PART_TEXT[part.status]}</span>
                  <p className="muted">{part.focus}</p>
                  {playable && (
                    <button onClick={() => jump({ part: part.index, segment: 0, offset_ms: 0 })} aria-label={`Play part ${part.index + 1} from the start`}>
                      ▶ Play from here
                    </button>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      )}

      <section className="card" aria-label="Bookmarks">
        <h2>Bookmarks</h2>
        <div className="row">
          <div>
            <label htmlFor={noteId}>Note (optional)</label>
            <input id={noteId} value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
          </div>
          <button onClick={() => void addBookmark()} disabled={here === null}>
            🔖 Bookmark this place
          </button>
        </div>
        {bookmarks.length === 0 ? (
          <p className="muted">No bookmarks yet. Start listening, then bookmark a place to come back to it.</p>
        ) : (
          <ul className="bookmarks">
            {bookmarks.map((b) => (
              <li key={b.id}>
                <button onClick={() => jump(b)} disabled={!lessons.has(b.part)}>
                  Part {b.part + 1} · {formatTime(b.offset_ms / 1000)}
                  {b.note !== "" ? ` — ${b.note}` : ""}
                </button>
                <button
                  onClick={() =>
                    void api
                      .deleteBookmark(b.id)
                      .then(() => setBookmarks((list) => list.filter((x) => x.id !== b.id)))
                      .catch((e: unknown) => setActionError(sessionMessage(e)))
                  }
                  aria-label={`Delete the bookmark at part ${b.part + 1}, ${formatTime(b.offset_ms / 1000)}`}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <PlayerBar
        state={state}
        controller={controller}
        partCount={isSettled(session) ? session.parts.length : null}
        describe={(index) => {
          const at = splitIndex(index);
          return `Part ${at.part + 1} of ${session.parts.length} · section ${at.segment + 1}`;
        }}
        resume={resume}
        onResume={() => {
          if (saved !== null) api.setSessionPosition(sessionId, saved.part).catch(() => undefined);
        }}
      />
    </div>
  );
}
