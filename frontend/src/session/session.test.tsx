import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ApiError, type ApiClient } from "../api/client";
import type { PlayerState } from "../player/PlayerController";
import { PART_LESSONS, SES_ID, lesson, segment, session, sessionPart } from "../test/fakes";
import { SAVE_EVERY_MS, positionOf, useListeningProgress } from "./useListeningProgress";
import { flattenSegments, isActive, isSettled, playlistIndex, splitIndex, useSession } from "./useSession";

function lessonOf(id: string, count: number) {
  return lesson({ id, status: "completed", segments: Array.from({ length: count }, (_, i) => segment(i)) });
}

describe("playlist indices", () => {
  it("round-trips part and segment", () => {
    expect(playlistIndex(2, 7)).toBe(2007);
    expect(splitIndex(2007)).toEqual({ part: 2, segment: 7 });
    expect(splitIndex(playlistIndex(0, 0))).toEqual({ part: 0, segment: 0 });
  });
  it("flattens parts in order with unique indices", () => {
    const map = new Map([
      [1, lessonOf(PART_LESSONS[1] as string, 2)],
      [0, lessonOf(PART_LESSONS[0] as string, 2)],
    ]);
    expect(flattenSegments(map).map((s) => s.index)).toEqual([0, 1, 1000, 1001]);
  });
  it("tells active from settled", () => {
    expect(isActive(session({ status: "planning" }))).toBe(true);
    expect(isActive(session({ status: "running" }))).toBe(true);
    for (const status of ["completed", "failed", "cancelled"] as const) expect(isSettled(session({ status }))).toBe(true);
    expect(isSettled(null)).toBe(false);
  });
});

describe("useSession", () => {
  it("polls while running and loads each ready part's lesson once", async () => {
    const states = [
      session({ status: "running", parts: [sessionPart(0), sessionPart(1, { status: "generating", lesson_id: null })] }),
      session({ status: "completed", parts: [sessionPart(0), sessionPart(1)] }),
    ];
    let n = 0;
    const getSession = vi.fn(() => Promise.resolve(states[Math.min(n++, 1)] as ReturnType<typeof session>));
    const getLesson = vi.fn((id: string) => Promise.resolve(lessonOf(id, 2)));
    const api = { getSession, getLesson } as unknown as ApiClient;
    const { result } = renderHook(() => useSession(api, SES_ID, 5));
    await waitFor(() => expect(result.current.lessons.size).toBe(2));
    expect(getLesson).toHaveBeenCalledTimes(2);
    expect(result.current.session?.status).toBe("completed");
    const calls = getSession.mock.calls.length;
    await new Promise((r) => setTimeout(r, 30));
    expect(getSession.mock.calls.length).toBe(calls); // settled: no more polling
  });

  it("reports an unknown session", async () => {
    const api = { getSession: vi.fn(() => Promise.reject(new ApiError(404, "not_found", "no", false))) } as unknown as ApiClient;
    const { result } = renderHook(() => useSession(api, SES_ID, 5));
    await waitFor(() => expect(result.current.notFound).toBe(true));
  });

  it("retries a lesson that failed to load", async () => {
    const getLesson = vi.fn().mockRejectedValueOnce(new ApiError(0, "network", "x", true)).mockImplementation((id: string) => Promise.resolve(lessonOf(id, 1)));
    const api = {
      getSession: vi.fn(() => Promise.resolve(session({ status: "completed", parts: [sessionPart(0)] }))),
      getLesson,
    } as unknown as ApiClient;
    const { result } = renderHook(() => useSession(api, SES_ID, 5));
    await waitFor(() => expect(result.current.lessons.size).toBe(1));
    expect(getLesson).toHaveBeenCalledTimes(2);
  });
});

function playerState(over: Partial<PlayerState> = {}): PlayerState {
  return { status: "idle", currentIndex: null, position: 0, duration: 0, rate: 1, available: 3, error: null, ...over };
}

describe("positionOf / useListeningProgress", () => {
  it("converts a playlist index and seconds", () => {
    expect(positionOf(playerState())).toBeNull();
    expect(positionOf(playerState({ currentIndex: 1003, position: 4.2504 }))).toEqual({ part: 1, segment: 3, offset_ms: 4250 });
  });

  it("saves on a new part, on pause, every 5 s while playing, and at the end", () => {
    vi.useFakeTimers();
    try {
      const putProgress = vi.fn((..._args: unknown[]) => Promise.resolve());
      const api = { putProgress } as unknown as ApiClient;
      const { rerender } = renderHook(({ s }) => useListeningProgress(api, "session", SES_ID, s), { initialProps: { s: playerState() } });
      expect(putProgress).not.toHaveBeenCalled();
      rerender({ s: playerState({ status: "playing", currentIndex: 0, position: 0 }) });
      expect(putProgress).toHaveBeenCalledTimes(1);
      expect(putProgress).toHaveBeenLastCalledWith("session", SES_ID, { part: 0, segment: 0, offset_ms: 0, completed: false });
      rerender({ s: playerState({ status: "playing", currentIndex: 0, position: 6 }) });
      act(() => void vi.advanceTimersByTime(SAVE_EVERY_MS));
      expect(putProgress).toHaveBeenCalledTimes(2);
      rerender({ s: playerState({ status: "paused", currentIndex: 0, position: 7.5 }) });
      expect(putProgress).toHaveBeenLastCalledWith("session", SES_ID, { part: 0, segment: 0, offset_ms: 7500, completed: false });
      rerender({ s: playerState({ status: "playing", currentIndex: 1000, position: 0 }) });
      expect(putProgress).toHaveBeenLastCalledWith("session", SES_ID, { part: 1, segment: 0, offset_ms: 0, completed: false });
      rerender({ s: playerState({ status: "finished", currentIndex: 2001, position: 9 }) });
      expect(putProgress).toHaveBeenLastCalledWith("session", SES_ID, { part: 2, segment: 1, offset_ms: 9000, completed: true });
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not save the not-yet-sought 0 s while a resumed part is loading", () => {
    const putProgress = vi.fn((..._args: unknown[]) => Promise.resolve());
    const api = { putProgress } as unknown as ApiClient;
    const { rerender } = renderHook(({ s }) => useListeningProgress(api, "session", SES_ID, s), {
      initialProps: { s: playerState({ status: "loading", currentIndex: 1000, position: 0 }) },
    });
    expect(putProgress).not.toHaveBeenCalled();
    rerender({ s: playerState({ status: "playing", currentIndex: 1000, position: 8.7 }) });
    expect(putProgress).toHaveBeenCalledTimes(1);
    expect(putProgress).toHaveBeenLastCalledWith("session", SES_ID, { part: 1, segment: 0, offset_ms: 8700, completed: false });
  });

  it("does nothing when disabled and survives a failed save", async () => {
    const putProgress = vi.fn().mockRejectedValue(new ApiError(0, "network", "x", true));
    const api = { putProgress } as unknown as ApiClient;
    const { rerender } = renderHook(({ s, on }) => useListeningProgress(api, "session", SES_ID, s, on), {
      initialProps: { s: playerState({ status: "playing", currentIndex: 0 }), on: false },
    });
    expect(putProgress).not.toHaveBeenCalled();
    rerender({ s: playerState({ status: "playing", currentIndex: 0 }), on: true });
    await Promise.resolve();
    expect(putProgress).toHaveBeenCalledTimes(1);
  });
});
