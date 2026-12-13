import { useEffect, useRef } from "react";
import type { ApiClient } from "../api/client";
import type { ItemKind, ListenPosition } from "../api/types";
import type { PlayerState } from "../player/PlayerController";
import { splitIndex } from "./useSession";

export const SAVE_EVERY_MS = 5000;

/** The place the player is at, as the server stores it (offset in whole milliseconds). */
export function positionOf(state: PlayerState): ListenPosition | null {
  if (state.currentIndex === null) return null;
  const { part, segment } = splitIndex(state.currentIndex);
  return { part, segment, offset_ms: Math.max(0, Math.round(state.position * 1000)) };
}

/**
 * Saves where the listener is: when the part changes, on pause or end, every 5 s while playing
 * and when the page is hidden. For a session the save also tells the server how far ahead to
 * write, so a failed save is only a lost bookmark of the place, never a broken player.
 */
export function useListeningProgress(api: ApiClient, kind: ItemKind, id: string, state: PlayerState, enabled = true): void {
  const latest = useRef(state);
  latest.current = state;
  const lastPlace = useRef<number | null>(null);
  const lastSaved = useRef<string>("");

  const save = useRef((_completed: boolean) => undefined as void);
  save.current = (completed: boolean) => {
    const place = positionOf(latest.current);
    if (place === null) return;
    const key = `${place.part}:${place.segment}:${Math.floor(place.offset_ms / 1000)}:${completed}`;
    if (key === lastSaved.current) return;
    lastSaved.current = key;
    api.putProgress(kind, id, { ...place, completed }).catch(() => {
      lastSaved.current = ""; // try again next time
    });
  };

  const status = state.status;
  const index = state.currentIndex;

  // part changed (or play began): tell the server straight away
  // Not while "loading": after "Continue" the player is still at 0 s until the saved second is
  // applied, and saving that would overwrite the very place we are resuming from (found in the
  // real-browser run, Phase 9 Task 6).
  const settled = status === "playing" || status === "paused";
  useEffect(() => {
    if (!enabled || index === null || !settled) return;
    if (lastPlace.current === index) return;
    lastPlace.current = index;
    save.current(false);
  }, [enabled, index, settled]);

  // pause / finish
  useEffect(() => {
    if (!enabled) return;
    if (status === "paused") save.current(false);
    if (status === "finished") save.current(true);
  }, [enabled, status]);

  // every 5 s while playing
  useEffect(() => {
    if (!enabled || status !== "playing") return;
    const timer = setInterval(() => save.current(false), SAVE_EVERY_MS);
    return () => clearInterval(timer);
  }, [enabled, status]);

  useEffect(() => {
    if (!enabled) return;
    const onHide = () => save.current(false);
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, [enabled]);
}
