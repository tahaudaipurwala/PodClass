import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, type ApiClient } from "../api/client";
import type { Lesson, Segment, Session } from "../api/types";

/** A session part's segment index inside the one playlist: part * 1000 + segment (lessons have at most 40). */
export const PART_STRIDE = 1000;
export const playlistIndex = (part: number, segment: number): number => part * PART_STRIDE + segment;
export const splitIndex = (index: number): { part: number; segment: number } => ({
  part: Math.floor(index / PART_STRIDE),
  segment: index % PART_STRIDE,
});

export interface SessionState {
  session: Session | null;
  /** The written lesson of each part that is ready, by part index. */
  lessons: ReadonlyMap<number, Lesson>;
  loadError: string | null;
  notFound: boolean;
  refresh(): void;
}

/** True while the server may still change the session (planning, or writing parts). */
export function isActive(session: Session | null): boolean {
  return session !== null && (session.status === "planning" || session.status === "running");
}

/** No more parts will come: the player may say "finished" instead of "waiting". */
export function isSettled(session: Session | null): boolean {
  return session !== null && !isActive(session);
}

/** Every segment of every loaded part as one list, indices made unique across parts. */
export function flattenSegments(lessons: ReadonlyMap<number, Lesson>): Segment[] {
  return [...lessons.entries()]
    .sort(([a], [b]) => a - b)
    .flatMap(([part, lesson]) => lesson.segments.map((s) => ({ ...s, index: playlistIndex(part, s.index) })));
}

/**
 * Loads a session and keeps it fresh (one request a second while it is being written; a part's
 * lesson is fetched once, when the part is ready, because a ready lesson never changes). Polling
 * again after a hiccup, like the podcast page.
 */
export function useSession(api: ApiClient, id: string, pollMs = 1000): SessionState {
  const [session, setSession] = useState<Session | null>(null);
  const [lessons, setLessons] = useState<ReadonlyMap<number, Lesson>>(new Map());
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [tick, setTick] = useState(0);
  const fetched = useRef(new Map<number, string>()); // part → lesson id already loaded or loading
  const refresh = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;
    let have: Session | null = null;

    const loadLesson = (part: number, lessonId: string) => {
      fetched.current.set(part, lessonId);
      api
        .getLesson(lessonId, abort.signal)
        .then((lesson) => {
          if (stopped) return;
          setLessons((old) => new Map(old).set(part, lesson));
        })
        .catch(() => {
          if (stopped) return;
          if (fetched.current.get(part) === lessonId) fetched.current.delete(part);
          if (timer === null) timer = setTimeout(load, Math.max(pollMs, 100)); // look again, which retries the lesson
        });
    };

    const load = () => {
      timer = null;
      api
        .getSession(id, abort.signal)
        .then((next) => {
          if (stopped) return;
          have = next;
          setSession(next);
          setLoadError(null);
          for (const part of next.parts) {
            if (part.status === "ready" && part.lesson_id !== null && fetched.current.get(part.index) !== part.lesson_id) {
              loadLesson(part.index, part.lesson_id);
            }
          }
          // keep polling while the server works, and until every ready part's lesson has arrived
          if (isActive(next)) timer = setTimeout(load, pollMs);
        })
        .catch((error: unknown) => {
          if (stopped || (error instanceof DOMException && error.name === "AbortError")) return;
          if (error instanceof ApiError && error.status === 404) {
            setNotFound(true);
            return;
          }
          setLoadError(error instanceof ApiError ? error.message : "Could not load the session.");
          if (have === null || isActive(have)) timer = setTimeout(load, Math.max(pollMs, 2000));
        });
    };
    load();
    return () => {
      stopped = true;
      abort.abort();
      if (timer !== null) clearTimeout(timer);
    };
  }, [api, id, pollMs, tick]);

  return { session, lessons, loadError, notFound, refresh };
}
