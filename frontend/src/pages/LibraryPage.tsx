import { Icon } from "../ui/Icon";
import { Loading } from "../ui/Skeleton";
import { useEffect, useId, useState, type CSSProperties } from "react";
import { ApiError, type ApiClient } from "../api/client";
import type { ItemKind, LibraryItem } from "../api/types";
import { SavedOnDevice } from "../offline/OfflineControls";
import type { OfflineLibrary } from "../offline/offlineLibrary";
import { formatTime } from "../player/PlayerBar";
import { lessonHash, podcastHash, sessionHash } from "../router";

export const SEARCH_DELAY_MS = 300;

const KIND_LABEL: Record<ItemKind, string> = { lesson: "Lesson", podcast: "Podcast", session: "Session" };

export function itemHash(item: Pick<LibraryItem, "kind" | "id">): string {
  return item.kind === "lesson" ? lessonHash(item.id) : item.kind === "podcast" ? podcastHash(item.id) : sessionHash(item.id);
}

function deleteMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 409) return "This item is still being made or used. Stop it first, then delete it.";
    if (error.status === 404) return "It was already deleted.";
    return error.message;
  }
  return "Could not delete it. Please try again.";
}

function describe(item: LibraryItem): string {
  const parts: string[] = [KIND_LABEL[item.kind]];
  if (item.duration_ms > 0) parts.push(`${Math.max(1, Math.round(item.duration_ms / 60000))} min`);
  if (item.kind === "session") parts.push(`${item.parts} parts`);
  if (item.bookmarks > 0) parts.push(`${item.bookmarks} bookmark${item.bookmarks === 1 ? "" : "s"}`);
  if (item.progress !== null) {
    parts.push(item.progress.completed ? "finished" : `stopped at ${formatTime(item.progress.offset_ms / 1000)}`);
  }
  return parts.join(" · ");
}

/** A stable cover colour for an item, so the same lesson always looks the same. */
function coverStyle(id: string): CSSProperties {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 360;
  return { "--cover-a": `hsl(${h} 42% 40%)`, "--cover-b": `hsl(${(h + 40) % 360} 46% 28%)` } as CSSProperties;
}
const KIND_ICON = { lesson: "lesson", podcast: "mic", session: "clock" } as const;

function ItemList({ items, onDelete, confirming, setConfirming }: {
  items: LibraryItem[];
  onDelete: (item: LibraryItem) => void;
  confirming: string | null;
  setConfirming: (key: string | null) => void;
}) {
  return (
    <ul className="library-list">
      {items.map((item) => {
        const key = `${item.kind}:${item.id}`;
        const title = item.title !== "" ? item.title : "Untitled";
        return (
          <li key={key} className="lib-card" style={coverStyle(item.id)}>
            <span className="lib-cover" aria-hidden="true">
              <Icon name={KIND_ICON[item.kind]} size={22} />
              <span className="lib-lang">{item.language.toUpperCase()}</span>
            </span>
            <a href={itemHash(item)}>{title}</a>
            <span className="muted"> {describe(item)}</span>
            {item.progress !== null && item.duration_ms > 0 && (
              <span className="lib-progress" aria-hidden="true"><span style={{ width: `${item.progress.completed ? 100 : Math.min(100, Math.round((item.progress.offset_ms / item.duration_ms) * 100))}%` }} /></span>
            )}
            {confirming === key ? (
              <span role="group" aria-label={`Delete ${title}?`}>
                {" "}
                <button onClick={() => onDelete(item)}>Yes, delete</button>
                <button onClick={() => setConfirming(null)}>Keep it</button>
              </span>
            ) : (
              <button className="lib-del" onClick={() => setConfirming(key)} aria-label={`Delete ${title}`}>
                <Icon name="trash" size={18} />
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function LibraryPage({ api, offline, searchDelayMs = SEARCH_DELAY_MS }: { api: ApiClient; offline?: OfflineLibrary | undefined; searchDelayMs?: number }) {
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<ItemKind | "">("");
  const [items, setItems] = useState<LibraryItem[] | null>(null);
  const [resumable, setResumable] = useState<LibraryItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const ids = { search: useId(), kind: useId() };

  useEffect(() => {
    const timer = setTimeout(() => setQuery(text), searchDelayMs);
    return () => clearTimeout(timer);
  }, [text, searchDelayMs]);

  useEffect(() => {
    const abort = new AbortController();
    api
      .listLibrary({ q: query, ...(kind !== "" ? { kind } : {}) }, abort.signal)
      .then((list) => {
        setItems(list);
        setError(null);
      })
      .catch((e: unknown) => {
        if (e instanceof DOMException && e.name === "AbortError") return;
        setError(e instanceof ApiError && e.code === "network" ? "Cannot reach the PodClass server. Is it running?" : "Could not load the library.");
      });
    return () => abort.abort();
  }, [api, query, kind, version]);

  useEffect(() => {
    const abort = new AbortController();
    api.listLibrary({ inProgress: true, limit: 5 }, abort.signal).then(setResumable).catch(() => undefined);
    return () => abort.abort();
  }, [api, version]);

  async function remove(item: LibraryItem) {
    setConfirming(null);
    setError(null);
    try {
      if (item.kind === "lesson") await api.deleteLesson(item.id);
      else if (item.kind === "podcast") await api.deletePodcast(item.id);
      else await api.deleteSession(item.id);
      setVersion((v) => v + 1);
    } catch (e) {
      setError(deleteMessage(e));
      if (e instanceof ApiError && e.status === 404) setVersion((v) => v + 1);
    }
  }

  const showResume = resumable.length > 0 && query === "" && kind === "";

  return (
    <>
      <section className="card">
        <h1>Your library</h1>
        <div className="row">
          <div>
            <label htmlFor={ids.search}>Search titles</label>
            <input id={ids.search} type="search" value={text} maxLength={100} onChange={(e) => setText(e.target.value)} />
          </div>
          <div>
            <label htmlFor={ids.kind}>Show</label>
            <select id={ids.kind} value={kind} onChange={(e) => setKind(e.target.value as ItemKind | "")}>
              <option value="">Everything</option>
              <option value="lesson">Lessons</option>
              <option value="podcast">Podcasts</option>
              <option value="session">Sessions</option>
            </select>
          </div>
        </div>
        {error !== null && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </section>

      {offline && <SavedOnDevice offline={offline} />}

      {showResume && (
        <section className="card" aria-label="Continue listening">
          <h2>Continue listening</h2>
          <ItemList items={resumable} onDelete={(i) => void remove(i)} confirming={confirming} setConfirming={setConfirming} />
        </section>
      )}

      <section className="card" aria-label="All items" aria-busy={items === null}>
        <h2>{query !== "" || kind !== "" ? "Matches" : "Everything"}</h2>
        {items === null ? (
          error === null && <Loading />
        ) : items.length === 0 ? (
          <div className="empty">
            <Icon name="library" size={40} />
            <p className="muted">{query !== "" || kind !== "" ? "Nothing matches." : "Nothing here yet. Make a lesson, a podcast or a session and it will appear here."}</p>
            {query === "" && kind === "" && <a className="button primary-link" href="#/">Make your first lesson</a>}
          </div>
        ) : (
          <ItemList items={items} onDelete={(i) => void remove(i)} confirming={confirming} setConfirming={setConfirming} />
        )}
      </section>
    </>
  );
}
