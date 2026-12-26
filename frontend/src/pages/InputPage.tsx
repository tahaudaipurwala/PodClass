import { useEffect, useId, useRef, useState, type DragEvent, type FormEvent } from "react";
import { ApiError, type ApiClient } from "../api/client";
import type { Level, VoiceList } from "../api/types";
import type { AudioFactory } from "../player/usePlayer";
import { loadPreferences, savePreferences, type Preferences } from "../storage/preferences";
import { useVoicePreview } from "../tutor/useVoicePreview";
import type { LessonStore } from "../storage/store";
import { PhotoNotes } from "../photo/PhotoNotes";
import { PdfNotes } from "../pdf/PdfNotes";
import { RecentLessons } from "./RecentLessons";
import { LanguageSelect, languageNote } from "../voice/LanguageSelect";
import { speechLanguage, useLanguages } from "../voice/languages";

/** Mirrors the backend limit (API_SPECIFICATION.md): counted in Unicode characters, not UTF-16 units. */
export const MAX_NOTES_CHARACTERS = 20_000;

export const countCharacters = (text: string): number => [...text.trim()].length;

const LEVELS: ReadonlyArray<{ value: Level; label: string }> = [
  { value: "school", label: "School" },
  { value: "undergraduate", label: "Undergraduate" },
  { value: "postgraduate", label: "Postgraduate" },
];

function messageFor(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === "network") return "Cannot reach the PodClass server. Is it running?";
    if (error.code === "rate_limited") return "The server is busy. Please wait a few seconds and try again.";
    return error.message;
  }
  return "Something went wrong. Please try again.";
}

export interface InputPageProps {
  api: ApiClient;
  onCreated: (lessonId: string) => void;
  store: LessonStore;
  /** Tests give a scripted audio element; the browser's own is used otherwise. */
  createAudio?: AudioFactory;
  /** Tests give a fixed set of saved choices; the browser's storage is used otherwise. */
  initialPreferences?: Preferences;
}

export function InputPage({ api, onCreated, store, createAudio, initialPreferences }: InputPageProps) {
  const [saved] = useState(() => initialPreferences ?? loadPreferences());
  const [notes, setNotes] = useState("");
  const [language, setLanguage] = useState<string>(saved.language);
  const [level, setLevel] = useState<Level>(saved.level);
  const [voice, setVoice] = useState(saved.voice); // "" = the language's default
  const [voices, setVoices] = useState<VoiceList | null>(null); // null = not loaded (the form works without it)
  const preview = useVoicePreview(api, createAudio);
  const { languages } = useLanguages(api);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ids = { notes: useId(), language: useId(), level: useId(), count: useId(), voice: useId() };

  useEffect(() => {
    const abort = new AbortController();
    api
      .getVoices(abort.signal)
      .then(setVoices)
      .catch(() => undefined); // an older or quiet server: no voice picker, the default voice is used
    return () => abort.abort();
  }, [api]);

  const spoken = speechLanguage(language);
  const choices = voices?.voices.filter((v) => v.language === spoken) ?? [];
  const chosen = choices.find((v) => v.id === voice) ?? null;
  // A remembered voice that this server no longer offers (or for another language) is quietly dropped.
  const effectiveVoice = chosen !== null && chosen.available ? chosen.id : "";
  const defaultId = voices?.default_voice[spoken] ?? null;
  const previewId = effectiveVoice !== "" ? effectiveVoice : defaultId;
  const previewVoice = voices?.voices.find((v) => v.id === previewId) ?? null;
  const nobodyCanSpeak = voices !== null && choices.length > 0 && choices.every((v) => !v.available);
  const previewing = preview.state.status !== "idle" && preview.state.voiceId === previewId;

  const characters = countCharacters(notes);
  const tooLong = characters > MAX_NOTES_CHARACTERS;
  const canSubmit = characters > 0 && !tooLong && !busy;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    try {
      preview.stop();
      const created = await api.createLesson({
        notes: notes.trim(),
        language,
        level,
        ...(effectiveVoice !== "" ? { voice: effectiveVoice } : {}),
      });
      savePreferences({ language, level, voice: effectiveVoice });
      onCreated(created.id);
    } catch (e) {
      setError(messageFor(e));
      setBusy(false);
    }
  }

  const formRef = useRef<HTMLFormElement>(null);
  const [dragging, setDragging] = useState(false);
  const [dropNote, setDropNote] = useState<string | null>(null);
  /** Hands a dropped file to the existing photo or PDF importer (they keep all their own checks), or reads a text file straight in. */
  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer?.files?.[0];
    if (file === undefined || busy) return;
    const root = formRef.current;
    const give = (accept: string) => {
      const input = root?.querySelector<HTMLInputElement>(`input[type="file"][accept*="${accept}"]`);
      if (!input) return false;
      const dt = new DataTransfer();
      dt.items.add(file);
      input.files = dt.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    };
    if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
      setDropNote(give("pdf") ? `Reading ${file.name}…` : "PDF import is not available here.");
    } else if (file.type.startsWith("image/")) {
      setDropNote(give("image") ? `Reading the photo ${file.name}…` : "Photo import is not available here.");
    } else if (file.type.startsWith("text/") || /\.(txt|md)$/i.test(file.name)) {
      void file.text().then((text) => { setNotes((cur) => (cur.trim() === "" ? text : `${cur.trimEnd()}\n\n${text}`)); setDropNote(`Added ${file.name}.`); });
    } else {
      setDropNote("Drop a PDF, a photo of a page, or a .txt file.");
    }
  }
  const pick = (accept: string) => formRef.current?.querySelector<HTMLInputElement>(`input[type="file"][accept*="${accept}"]`)?.click();

  return (
    <>
    <form ref={formRef} className="card input-form" onSubmit={(e) => void submit(e)} aria-busy={busy}>
      <h1>Turn your notes into a lesson</h1>
      <p className="muted">Paste text from your notes or textbook. PodClass explains it step by step and reads it aloud.</p>

      <div
        className={`dropzone${dragging ? " is-over" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
      <label htmlFor={ids.notes}>Your notes</label>
      <textarea
        id={ids.notes}
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        rows={8}
        placeholder="For example: Ohm's law says V = I R ..."
        aria-describedby={ids.count}
        aria-invalid={tooLong}
        disabled={busy}
      />
      <p id={ids.count} className={tooLong ? "error" : "muted"}>
        {characters.toLocaleString("en-US")} / {MAX_NOTES_CHARACTERS.toLocaleString("en-US")} characters
        {tooLong ? " — too long; please shorten it" : ""}
      </p>
      <div className="drop-chips" aria-label="Ways to add notes">
        <button type="button" className="chip-btn" disabled={busy} onClick={() => document.getElementById(ids.notes)?.focus()}>Paste text</button>
        <button type="button" className="chip-btn" disabled={busy} onClick={() => pick("pdf")}>Import a PDF</button>
        <button type="button" className="chip-btn" disabled={busy} onClick={() => pick("image")}>Add a page photo</button>
        <span className="muted drop-hint">or drop a PDF, photo or .txt file here</span>
      </div>
      <p className="muted" role="status" aria-live="polite">{dropNote ?? ""}</p>
      </div>

      <div className="import-grid">
      <PhotoNotes
        api={api}
        language={language}
        disabled={busy}
        onText={(text) => {
          setNotes((current) => (current.trim() === "" ? text : `${current.trimEnd()}\n\n${text}`));
          document.getElementById(ids.notes)?.focus();
        }}
      />

      <PdfNotes
        disabled={busy}
        onText={(text) => {
          setNotes((current) => (current.trim() === "" ? text : `${current.trimEnd()}\n\n${text}`));
          document.getElementById(ids.notes)?.focus();
        }}
      />
      </div>

      <div className="row">
        <div>
          <label htmlFor={ids.language}>Language</label>
          <LanguageSelect
            id={ids.language}
            value={language}
            languages={languages}
            onChange={(code) => {
              preview.stop();
              setLanguage(code);
              setVoice(""); // voices belong to a language
            }}
            disabled={busy}
          />
        </div>
        <div>
          <label htmlFor={ids.level}>Level</label>
          <select id={ids.level} value={level} onChange={(e) => setLevel(e.target.value as Level)} disabled={busy}>
            {LEVELS.map((l) => (
              <option key={l.value} value={l.value}>
                {l.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {languageNote(languages.find((l) => l.code === language)) !== "" && (
        <p className="muted" data-testid="language-note">
          {languageNote(languages.find((l) => l.code === language))}
        </p>
      )}

      {voices !== null && choices.length > 0 && (
        <div className="voice-picker">
          <label htmlFor={ids.voice}>Voice</label>
          <div className="voice-row">
            <select
              id={ids.voice}
              value={effectiveVoice}
              onChange={(e) => {
                preview.stop();
                setVoice(e.target.value);
              }}
              disabled={busy}
            >
              <option value="">Default voice</option>
              {choices.map((v) => (
                <option key={v.id} value={v.id} disabled={!v.available}>
                  {v.name} — {v.description}
                  {v.available ? "" : " (not available on this server)"}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="secondary"
              onClick={() => (previewing && preview.state.status === "playing" ? preview.stop() : void preview.play(previewId ?? ""))}
              disabled={busy || previewVoice === null || !previewVoice.available || preview.state.status === "loading"}
              aria-label={
                previewVoice === null
                  ? "Hear this voice"
                  : previewing && preview.state.status === "playing"
                    ? `Stop the ${previewVoice.name} sample`
                    : `Hear ${previewVoice.name}`
              }
            >
              {preview.state.status === "loading" && previewing ? "Loading…" : previewing && preview.state.status === "playing" ? "Stop" : "▶ Hear it"}
            </button>
          </div>
          {nobodyCanSpeak && (
            <p className="muted">
              This server cannot speak {languages.find((l) => l.code === language)?.name ?? "this language"} right now, so the lesson will be text only.
            </p>
          )}
          {preview.state.error !== null && (
            <p role="alert" className="error">
              {preview.state.error}
            </p>
          )}
        </div>
      )}

      {error !== null && (
        <p role="alert" className="error">
          {error}
        </p>
      )}

      <button type="submit" className="primary" disabled={!canSubmit}>
        {busy ? "Starting…" : "Create lesson"}
      </button>
    </form>
    <RecentLessons store={store} />
    </>
  );
}
