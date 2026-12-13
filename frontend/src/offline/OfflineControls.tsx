import { useCallback, useEffect, useState } from "react";
import type { ApiClient } from "../api/client";
import { OfflineError, formatBytes, type OfflineLibrary, type SavedLessonInfo } from "./offlineLibrary";

/** "Save for offline" for one finished lesson. Hidden where the browser cannot do it. */
export function OfflineButton({ api, offline, lessonId, completed, fromDevice }: { api: ApiClient; offline: OfflineLibrary; lessonId: string; completed: boolean; fromDevice: boolean }) {
  const [saved, setSaved] = useState<boolean | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void offline.isSaved(lessonId).then((v) => live && setSaved(v));
    return () => {
      live = false;
    };
  }, [offline, lessonId]);

  const save = useCallback(async () => {
    setError(null);
    setProgress({ done: 0, total: 1 });
    try {
      // The exact record the server holds (the page's own view of the lesson is a trimmed copy).
      const lesson = await api.getLesson(lessonId);
      await offline.save(api, lesson, setProgress);
      setSaved(true);
    } catch (e) {
      setError(e instanceof OfflineError ? e.message : "Could not save the lesson. Check the connection and try again.");
    } finally {
      setProgress(null);
    }
  }, [api, offline, lessonId]);

  const remove = useCallback(async () => {
    setError(null);
    try {
      await offline.remove(lessonId);
      setSaved(false);
    } catch {
      setError("Could not remove the saved copy.");
    }
  }, [offline, lessonId]);

  if (!offline.supported || !completed || saved === null) return null;
  return (
    <div className="offline-controls">
      {fromDevice && <p className="muted">You are listening to the copy saved on this device.</p>}
      {progress !== null ? (
        <p role="status">
          Saving for offline… {progress.done} of {progress.total} audio files
        </p>
      ) : saved ? (
        <p>
          <span role="status">Saved on this device.</span> <button onClick={() => void remove()}>Remove from this device</button>
        </p>
      ) : (
        <button onClick={() => void save()}>Save for offline</button>
      )}
      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** The lessons kept on this device, with a way to open and remove each. Empty when there are none. */
export function SavedOnDevice({ offline, refreshKey = 0 }: { offline: OfflineLibrary; refreshKey?: number }) {
  const [items, setItems] = useState<SavedLessonInfo[]>([]);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let live = true;
    void offline.list().then((list) => live && setItems(list));
    return () => {
      live = false;
    };
  }, [offline, version, refreshKey]);
  if (items.length === 0) return null;
  return (
    <section className="card" aria-label="Saved on this device">
      <h2>Saved on this device</h2>
      <p className="muted">These play without the server. Remove them to free space.</p>
      <ul className="library-list">
        {items.map((item) => (
          <li key={item.id}>
            <a href={`#/lesson/${item.id}`}>{item.title !== "" ? item.title : "Untitled"}</a>
            <span className="muted"> {formatBytes(item.bytes)}</span>
            <button
              aria-label={`Remove ${item.title !== "" ? item.title : "this lesson"} from this device`}
              onClick={() => void offline.remove(item.id).then(() => setVersion((v) => v + 1))}
            >
              🗑
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
