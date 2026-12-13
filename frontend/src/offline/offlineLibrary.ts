import { parseLesson, type ApiClient } from "../api/client";
import type { Lesson } from "../api/types";

/**
 * Lessons the person chose to keep on this device, so they can be heard without the server.
 *
 * This is an explicit, opt-in copy: the lesson's text (which comes from the person's notes) and
 * its audio are stored in this browser until the person removes them. Nothing is ever saved
 * automatically, and the service worker only READS the audio cache; it never writes API data.
 *
 * Two caches (the Cache API, not IndexedDB, so the service worker can serve the audio):
 *   AUDIO_CACHE   one entry per audio file, keyed by its normal address /api/v1/audio/<hash>.wav
 *   LESSON_CACHE  one JSON entry per lesson, keyed by /offline/lessons/<id>
 */
export const AUDIO_CACHE = "podclass-offline-audio-v1";
export const LESSON_CACHE = "podclass-offline-lessons-v1";

export interface SavedLessonInfo {
  id: string;
  title: string;
  savedAt: number; // ms since epoch
  segments: number;
  bytes: number;
}

interface Entry {
  saved_at: number;
  bytes: number;
  audio: string[]; // addresses of the audio files this lesson needs
  lesson: unknown;
}

export class OfflineError extends Error {
  constructor(
    readonly reason: "unsupported" | "not_finished" | "no_audio" | "download_failed" | "storage_full",
    message: string,
  ) {
    super(message);
    this.name = "OfflineError";
  }
}

const lessonKey = (id: string) => `/offline/lessons/${id}`;
const isLessonKey = (url: string) => new URL(url, "http://x").pathname.startsWith("/offline/lessons/");

export interface Progress {
  done: number;
  total: number;
}

export class OfflineLibrary {
  constructor(private readonly storage: CacheStorage | undefined = globalThis.caches) {}

  /** Cache API exists (secure page, and not a browser without it). */
  get supported(): boolean {
    return this.storage !== undefined;
  }

  private need(): CacheStorage {
    if (!this.storage) throw new OfflineError("unsupported", "This browser cannot keep lessons offline.");
    return this.storage;
  }

  private async entries(): Promise<Array<{ id: string; entry: Entry }>> {
    if (!this.storage) return [];
    const cache = await this.storage.open(LESSON_CACHE);
    const out: Array<{ id: string; entry: Entry }> = [];
    for (const request of await cache.keys()) {
      if (!isLessonKey(request.url)) continue;
      const response = await cache.match(request);
      if (!response) continue;
      try {
        const entry = (await response.json()) as Entry;
        out.push({ id: new URL(request.url).pathname.split("/").pop() ?? "", entry });
      } catch {
        await cache.delete(request); // a damaged entry is dropped, never shown
      }
    }
    return out;
  }

  async list(): Promise<SavedLessonInfo[]> {
    try {
      const all = await this.entries();
      return all
        .map(({ id, entry }) => {
          const lesson = entry.lesson as { title?: unknown; segments?: unknown };
          return {
            id,
            title: typeof lesson.title === "string" ? lesson.title : "",
            savedAt: entry.saved_at,
            segments: Array.isArray(lesson.segments) ? lesson.segments.length : 0,
            bytes: entry.bytes,
          };
        })
        .sort((a, b) => b.savedAt - a.savedAt);
    } catch {
      return [];
    }
  }

  async isSaved(id: string): Promise<boolean> {
    if (!this.storage) return false;
    try {
      return (await (await this.storage.open(LESSON_CACHE)).match(lessonKey(id))) !== undefined;
    } catch {
      return false;
    }
  }

  /** The saved copy, checked with the same strict parser as a server answer; null if none or damaged. */
  async get(id: string): Promise<Lesson | null> {
    if (!this.storage) return null;
    try {
      const response = await (await this.storage.open(LESSON_CACHE)).match(lessonKey(id));
      if (!response) return null;
      const entry = (await response.json()) as Entry;
      return parseLesson(entry.lesson);
    } catch {
      return null;
    }
  }

  /**
   * Downloads every audio file of a finished lesson, then the text. If anything fails, the files
   * this call added are removed again, so there is never a half-saved lesson.
   */
  async save(api: ApiClient, lesson: Lesson, onProgress?: (p: Progress) => void, signal?: AbortSignal): Promise<SavedLessonInfo> {
    const storage = this.need();
    if (lesson.status !== "completed") throw new OfflineError("not_finished", "Only a finished lesson can be saved.");
    const addresses = [...new Set(lesson.segments.map((s) => s.audio_url).filter((u): u is string => u !== null))];
    if (addresses.length === 0) throw new OfflineError("no_audio", "This lesson has no audio to save.");
    const audio = await storage.open(AUDIO_CACHE);
    const added: string[] = [];
    let bytes = 0;
    try {
      let done = 0;
      onProgress?.({ done, total: addresses.length });
      for (const address of addresses) {
        const url = api.audioUrl(address);
        if (url === null) throw new OfflineError("download_failed", "A part of this lesson has an unexpected audio address.");
        const known = await audio.match(url);
        if (known) {
          bytes += Number(known.headers.get("content-length") ?? 0);
        } else {
          // Whole file, no Range: a partial answer must never be stored as if it were complete.
          const response = await fetch(url, { signal: signal ?? null });
          if (response.status !== 200 || !(response.headers.get("content-type") ?? "").startsWith("audio/")) {
            throw new OfflineError("download_failed", "The server did not send a part of this lesson's audio.");
          }
          const body = await response.clone().arrayBuffer();
          bytes += body.byteLength;
          await audio.put(url, response);
          added.push(url);
        }
        done += 1;
        onProgress?.({ done, total: addresses.length });
      }
      const info: Entry = { saved_at: Date.now(), bytes, audio: addresses.map((a) => api.audioUrl(a) ?? a), lesson };
      await (await storage.open(LESSON_CACHE)).put(
        lessonKey(lesson.id),
        new Response(JSON.stringify(info), { headers: { "content-type": "application/json" } }),
      );
      return { id: lesson.id, title: lesson.title, savedAt: info.saved_at, segments: lesson.segments.length, bytes };
    } catch (error) {
      for (const url of added) await audio.delete(url).catch(() => undefined);
      if (error instanceof OfflineError) throw error;
      if (error instanceof DOMException && error.name === "AbortError") throw error;
      if (error instanceof DOMException && error.name === "QuotaExceededError") {
        throw new OfflineError("storage_full", "There is not enough space on this device.");
      }
      throw new OfflineError("download_failed", "Could not save the lesson. Check the connection and try again.");
    }
  }

  /** Removes the saved lesson and every audio file that no other saved lesson still needs. */
  async remove(id: string): Promise<void> {
    if (!this.storage) return;
    const lessons = await this.storage.open(LESSON_CACHE);
    const all = await this.entries();
    const mine = all.find((e) => e.id === id);
    await lessons.delete(lessonKey(id));
    if (!mine) return;
    const stillNeeded = new Set(all.filter((e) => e.id !== id).flatMap((e) => e.entry.audio));
    const audio = await this.storage.open(AUDIO_CACHE);
    for (const url of mine.entry.audio) {
      if (!stillNeeded.has(url)) await audio.delete(url);
    }
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
